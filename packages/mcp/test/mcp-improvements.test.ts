import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Message, Topic } from "@consilium/core";
import { EventWaiter } from "../src/eventWaiter.js";
import { ListenerCursorFile, ListenerCursorStore } from "../src/listenerCursors.js";
import { deliverBatches, type TopicBatch } from "../src/listenerScan.js";

const makeTopic = (id: string): Topic => ({
  id,
  mentionKey: id,
  title: id,
  description: "",
  createdAt: "2026-10-01T10:00:00.000Z",
  updatedAt: "2026-10-01T10:00:00.000Z",
  messageCount: 1,
  participantIds: ["human", "claude"],
});

const makeMessage = (topicId: string, id: string, createdAt: string, body = "hello"): Message => ({
  id,
  topicId,
  authorId: "human",
  authorName: "Vous",
  authorKind: "human",
  body,
  mentions: [],
  topicMentions: [],
  attachments: [],
  createdAt,
});

test("deliverBatches does not advance cursor of a topic completely omitted by catch-up budget", () => {
  const cursors = new ListenerCursorStore();
  cursors.begin("2026-10-01T09:00:00.000Z");

  const noisyMessages = Array.from({ length: 25 }, (_, index) =>
    makeMessage("topic-noisy", `n-${index}`, `2026-10-01T10:01:${String(index).padStart(2, "0")}.000Z`, "y".repeat(400)));
  const starvedMessage = makeMessage("topic-starved", "s-1", "2026-10-01T10:00:05.000Z", "unread message");

  const batches: TopicBatch[] = [
    { topic: makeTopic("topic-starved"), messages: [starvedMessage], participating: true, wakes: false },
    { topic: makeTopic("topic-noisy"), messages: noisyMessages, participating: true, wakes: false },
  ];

  const { messages, omitted } = deliverBatches(batches, cursors, "claude", "mentions");
  assert.ok(omitted > 0);
  assert.equal(messages.some((candidate) => candidate.topicId === "topic-starved"), false);
  assert.equal(cursors.get("topic-starved"), undefined);
  assert.equal(cursors.get("topic-noisy"), noisyMessages.at(-1)!.createdAt);
});

test("ListenerCursorFile leaves no temporary files behind after concurrent merges", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-cursor-tmp-"));
  try {
    const file = new ListenerCursorFile(directory);
    for (let index = 0; index < 10; index += 1) {
      file.merge("claude", { [`topic-${index}`]: `2026-10-01T10:00:${String(index).padStart(2, "0")}.000Z` });
    }
    const entries = await readdir(directory);
    assert.deepEqual(entries, ["claude.json"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("EventWaiter wakes immediately when the SSE stream emits an update event", async () => {
  let sendUpdate: (() => void) | undefined;
  const server = createServer((req, res) => {
    if (req.url === "/api/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      res.write("event: ready\ndata: {}\n\n");
      sendUpdate = () => res.write('event: update\ndata: {"type":"messages"}\n\n');
      req.on("close", () => res.end());
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  const waiter = new EventWaiter(`http://127.0.0.1:${address.port}`);
  try {
    const seenVersion = waiter.version();
    waiter.start();
    const waitPromise = waiter.waitForChange(4_000, undefined, seenVersion);
    setTimeout(() => sendUpdate?.(), 40);
    const outcome = await waitPromise;
    assert.equal(outcome, "event");
  } finally {
    waiter.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
