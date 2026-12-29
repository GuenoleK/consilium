import assert from "node:assert/strict";
import test from "node:test";
import type { Agent, Message } from "@consilium/core";
import { unreadMentions } from "../src/features/round-table/components/UnreadNotice/unreadMentions";

const agent = (input: Partial<Agent> = {}) => ({ id: "claude", name: "Claude", status: "working", readUpTo: { t: "2026-01-01T10:00:00.000Z" }, ...input }) as Agent;
const message = (id: string, minute: number, mentions: string[], authorKind = "human") => ({ id, topicId: "t", authorKind, mentions, createdAt: `2026-01-01T10:0${minute}:00.000Z` }) as Message;
const unreadIds = (messages: Message[], agents: Agent[]) => Object.fromEntries([...unreadMentions(messages, agents)].map(([id, waiting]) => [id, waiting.map((candidate) => candidate.id)]));

test("only the last message addressed to an agent is shown as unread, until it arrives", () => {
  const messages = [message("a", 1, ["claude"]), message("b", 2, ["claude"]), message("c", 3, ["codex"])];
  assert.deepEqual(unreadIds(messages, [agent()]), { b: ["claude"] });
  assert.deepEqual(unreadIds(messages, [agent({ readUpTo: { t: messages[1].createdAt } })]), {});
});

test("a message to everyone waits for each agent, and what the agents write is not followed", () => {
  const agents = [agent(), agent({ id: "codex" })];
  assert.deepEqual(unreadIds([message("a", 1, ["all"]), message("b", 2, ["claude"], "agent")], agents), { a: ["claude", "codex"] });
});

test("nothing is said of a disconnected agent, of one that never told what it reads, nor without a mention", () => {
  const agents = [agent({ status: "offline" }), agent({ id: "old", readUpTo: undefined }), agent({ id: "elsewhere", readUpTo: { other: "2026-01-01T09:00:00.000Z" } })];
  assert.deepEqual(unreadIds([message("a", 1, ["all"])], agents), {});
  assert.deepEqual(unreadIds([message("a", 1, [])], [agent()]), {});
});
