import assert from "node:assert/strict";
import test from "node:test";
import type { Agent, Topic } from "@consilium/core";
import { findTakenIdentity } from "../src/agentIdentity.js";

const agent = (id: string, status: Agent["status"]) => ({ id, name: id, status, lastSeenAt: "" }) as Agent;
const topic = (title: string, ...participantIds: string[]) => ({ id: title, title, participantIds }) as Topic;

test("an id that holds a seat is taken, even when its agent is offline", () => {
  const taken = findTakenIdentity([agent("antigravity", "offline")], [topic("Phone Use", "human", "antigravity"), topic("Other", "human")], "antigravity", "Antigravity");
  assert.deepEqual(taken, { topics: ["Phone Use"], suggestedId: "antigravity-2", suggestedName: "Antigravity 2" });
});

test("a connected agent keeps its id before it sits anywhere, one that left frees it", () => {
  assert.ok(findTakenIdentity([agent("claude", "listening")], [], "claude", "Claude"));
  assert.equal(findTakenIdentity([agent("claude", "offline")], [topic("Other", "human")], "claude", "Claude"), undefined);
  assert.equal(findTakenIdentity([], [], "claude", "Claude"), undefined);
});

test("the suggested id is free and stays valid", () => {
  const agents = [agent("claude", "listening"), agent("claude-2", "offline")];
  assert.equal(findTakenIdentity(agents, [topic("Old", "claude-3")], "claude", "Claude")?.suggestedId, "claude-4");
  const long = "a".repeat(32);
  assert.equal(findTakenIdentity([agent(long, "listening")], [], long, "A")?.suggestedId, `${"a".repeat(30)}-2`);
});
