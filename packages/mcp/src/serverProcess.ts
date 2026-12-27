import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONSILIUM_VERSION } from "@consilium/core";

export interface ServerOptions {
  baseUrl?: string;
  dataDir?: string;
  serverEntry?: string;
  startTimeoutMs?: number;
  version?: string;
}

type Probe = { state: "up"; pid?: number; version?: string } | { state: "down" } | { state: "foreign" };
interface ServerRecord { pid?: number; stopped?: boolean }

const probeTimeoutMs = 1_500;
const probeIntervalMs = 150;
// Long enough for a development server to reload without losing its port to the built one.
const absenceBeforeReviveMs = 10_000;
const maxLogBytes = 1024 * 1024;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A server without a version predates versions. */
const isOlder = (version = "0", reference: string) => {
  const [left, right] = [version, reference].map((value) => value.split(".").map(Number));
  const index = right.findIndex((part, position) => part !== (left[position] ?? 0));
  return index >= 0 && (left[index] ?? 0) < right[index];
};

/** Find, start and stop the local Consilium server, which serves both the API and the built UI. */
export class ServerProcess {
  readonly url: string;
  private readonly dataDir: string;
  private readonly serverEntry: string;
  private readonly startTimeoutMs: number;
  private readonly version: string;
  private starting?: Promise<"started">;
  private absentSince?: number;

  constructor(options: ServerOptions = {}) {
    this.url = (options.baseUrl || process.env.CONSILIUM_API_URL || `http://127.0.0.1:${process.env.CONSILIUM_PORT || 4337}`).replace(/\/+$/, "");
    this.dataDir = options.dataDir || process.env.CONSILIUM_DATA_DIR || join(homedir(), ".consilium");
    this.serverEntry = options.serverEntry || fileURLToPath(new URL("../../server/dist/index.js", import.meta.url));
    this.startTimeoutMs = options.startTimeoutMs ?? 15_000;
    this.version = options.version || CONSILIUM_VERSION;
  }

  private get port() { return new URL(this.url).port || "80"; }
  private get recordPath() { return join(this.dataDir, `server-${this.port}.json`); }
  get logPath() { return join(this.dataDir, "server.log"); }

  /** Only a server on this computer can be started from here. */
  get isLocal() {
    const { protocol, hostname } = new URL(this.url);
    return protocol === "http:" && ["127.0.0.1", "localhost"].includes(hostname);
  }

  async probe(): Promise<Probe> {
    let response: Response;
    try {
      response = await fetch(`${this.url}/api/health`, { signal: AbortSignal.timeout(probeTimeoutMs) });
    } catch {
      return { state: "down" };
    }
    const health = await response.json().catch(() => undefined) as { ok?: boolean; pid?: number; version?: string } | undefined;
    return response.ok && health?.ok === true ? { state: "up", pid: health.pid, version: health.version } : { state: "foreign" };
  }

  /** True after `consilium stop`, until someone starts the server or joins the table again. */
  get wasStopped() { return this.readRecord().stopped === true; }

  async ensure(): Promise<"running" | "started"> {
    const probe = await this.probe();
    if (probe.state === "up" && !this.isOutdated(probe)) return "running";
    if (probe.state === "foreign") throw new Error(`${this.url} is used by another program. Set CONSILIUM_PORT and CONSILIUM_API_URL to a free port.`);
    if (!this.isLocal) throw new Error(`Consilium is unreachable at ${this.url}, and only a local server can be started from here.`);
    this.starting ??= this.replaceAndStart(probe).finally(() => { this.starting = undefined; });
    return this.starting;
  }

  /** Stop the server started by this tool. A server started elsewhere (npm run dev) is left alone. */
  async stop(): Promise<"stopped" | "not-running" | "not-ours"> {
    const probe = await this.probe();
    if (probe.state !== "up") return "not-running";
    if (!probe.pid || probe.pid !== this.readRecord().pid) return "not-ours";
    this.writeRecord({ stopped: true });
    await this.end(probe.pid);
    return "stopped";
  }

  /** Each agent app updates its own copy of the plugin: the newest copy in use serves the site. */
  private isOutdated({ pid, version }: { pid?: number; version?: string }) {
    return this.isLocal && pid !== undefined && pid === this.readRecord().pid && isOlder(version, this.version);
  }

  private async replaceAndStart(probe: Probe) {
    if (probe.state === "up" && probe.pid) await this.end(probe.pid);
    return this.start();
  }

  private async end(pid: number) {
    try {
      process.kill(pid);
    } catch (error) {
      // Another agent may have ended it first.
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const probe = await this.probe();
      if (probe.state !== "up" || probe.pid !== pid) return;
      await sleep(probeIntervalMs);
    }
    throw new Error(`The Consilium server (process ${pid}) did not stop.`);
  }

  get canAutoStart() { return process.env.CONSILIUM_AUTOSTART !== "0" && this.isLocal; }

  /**
   * For a listener whose server vanished: some agent apps (Codex and Antigravity on Windows) end every process they
   * started when they close, the site included. Bring it back, unless the user stopped it.
   */
  async reviveIfLost(): Promise<void> {
    const now = Date.now();
    if (!this.absentSince || now - this.absentSince > 3 * absenceBeforeReviveMs) this.absentSince = now;
    if (!this.canAutoStart || this.wasStopped || now - this.absentSince < absenceBeforeReviveMs) return;
    this.absentSince = undefined;
    await this.ensure().catch(() => undefined);
  }

  private async start(): Promise<"started"> {
    if (!existsSync(this.serverEntry)) throw new Error("Consilium is not built yet. Run `npm install` and `npm run build` in its folder.");
    mkdirSync(this.dataDir, { recursive: true });
    const tooLong = existsSync(this.logPath) && statSync(this.logPath).size > maxLogBytes;
    const log = openSync(this.logPath, tooLong ? "w" : "a");
    // Detached with its own output: the site must outlive the agent that happened to start it.
    const child = spawn(process.execPath, [this.serverEntry], {
      cwd: this.dataDir,
      detached: true,
      windowsHide: true,
      stdio: ["ignore", log, log],
      env: { ...process.env, CONSILIUM_PORT: this.port },
    });
    closeSync(log);
    let exitedAt = 0;
    const onExit = () => { exitedAt ||= Date.now(); };
    child.once("error", onExit);
    child.once("exit", onExit);
    child.unref();

    let deadline = Date.now() + this.startTimeoutMs;
    while (Date.now() < deadline) {
      const probe = await this.probe();
      if (probe.state === "up") {
        // Two agents may start at once: the second server finds the port taken and exits, and only
        // the one that answers is recorded.
        if (probe.pid === child.pid) this.writeRecord({ pid: child.pid });
        return "started";
      }
      if (exitedAt) deadline = Math.min(deadline, exitedAt + 2_000);
      await sleep(probeIntervalMs);
    }
    throw new Error(`Consilium could not start. Details are in ${this.logPath}`);
  }

  private readRecord(): ServerRecord {
    try {
      return JSON.parse(readFileSync(this.recordPath, "utf8")) as ServerRecord;
    } catch {
      return {};
    }
  }

  private writeRecord(record: ServerRecord) {
    writeFileSync(this.recordPath, JSON.stringify(record), "utf8");
  }
}
