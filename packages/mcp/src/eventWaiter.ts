export type EventWaitOutcome = "event" | "timeout" | "aborted";

interface Waiter {
  resolve: (outcome: EventWaitOutcome) => void;
}

const backoffStepsMs = [1_000, 3_000, 5_000];

/**
 * Maintains an optional SSE subscription to `/api/events` so `wait_for_messages`
 * and `consilium-listen` wake in milliseconds when new events arrive, while
 * degrading smoothly to short polling if SSE is temporarily unavailable.
 */
export class EventWaiter {
  private closed = false;
  private started = false;
  private connected = false;
  private eventVersion = 0;
  private abortController?: AbortController;
  private readonly waiters = new Set<Waiter>();

  constructor(private readonly baseUrl: string) {}

  get isConnected() {
    return this.connected;
  }

  version() {
    return this.eventVersion;
  }

  start() {
    if (this.closed || this.started) return;
    this.started = true;
    void this.runLoop();
  }

  private notifyUpdate() {
    this.eventVersion += 1;
    for (const waiter of this.waiters) {
      waiter.resolve("event");
    }
    this.waiters.clear();
  }

  private async runLoop() {
    let attempt = 0;
    while (!this.closed) {
      const controller = new AbortController();
      this.abortController = controller;
      try {
        const response = await fetch(`${this.baseUrl}/api/events`, {
          headers: { accept: "text/event-stream" },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) {
          throw new Error(`SSE connection failed: ${response.status}`);
        }
        this.connected = true;
        attempt = 0;
        await this.consumeStream(response.body);
      } catch {
        // Reconnect below unless closed.
      } finally {
        this.connected = false;
        if (this.abortController === controller) {
          this.abortController = undefined;
        }
      }
      if (this.closed) break;
      const delay = backoffStepsMs[Math.min(attempt, backoffStepsMs.length - 1)];
      attempt += 1;
      await this.sleep(delay);
    }
  }

  private async consumeStream(body: ReadableStream<Uint8Array>) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let eventName = "";
    let hasData = false;

    const dispatch = () => {
      if (!hasData && !eventName) return;
      if (eventName === "update") {
        this.notifyUpdate();
      }
      eventName = "";
      hasData = false;
    };

    try {
      while (!this.closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex >= 0) {
          const line = buffer.slice(0, newlineIndex).replace(/\r$/, "");
          buffer = buffer.slice(newlineIndex + 1);
          if (line === "") {
            dispatch();
          } else if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            hasData = true;
          }
          newlineIndex = buffer.indexOf("\n");
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  private sleep(ms: number) {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      timer.unref?.();
    });
  }

  waitForChange(maxMs: number, signal?: AbortSignal, afterVersion = this.eventVersion): Promise<EventWaitOutcome> {
    if (signal?.aborted) return Promise.resolve("aborted");
    if (this.eventVersion !== afterVersion) return Promise.resolve("event");
    if (maxMs <= 0) return Promise.resolve("timeout");

    this.start();
    const effectiveMs = this.connected ? Math.min(5_000, maxMs) : Math.min(1_000, maxMs);

    return new Promise<EventWaitOutcome>((resolve) => {
      let settled = false;
      const waiter: Waiter = {
        resolve: (outcome) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          this.waiters.delete(waiter);
          resolve(outcome);
        },
      };

      const onAbort = () => waiter.resolve("aborted");
      const timer = setTimeout(() => waiter.resolve("timeout"), effectiveMs);
      timer.unref?.();
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiters.add(waiter);
    });
  }

  close() {
    this.closed = true;
    this.connected = false;
    this.abortController?.abort();
    this.abortController = undefined;
    for (const waiter of this.waiters) {
      waiter.resolve("aborted");
    }
    this.waiters.clear();
  }
}
