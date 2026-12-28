import assert from "node:assert/strict";
import test from "node:test";
import type { Topic } from "@consilium/core";
import { findTopic } from "../src/findTopic.js";

const topic = (id: string, title: string, archivedAt?: string) => ({ id, title, mentionKey: `key-${id}`, archivedAt }) as Topic;

test("a topic is found the way a user names it", () => {
  const topics = [topic("1", "Ailo • Phone Use", "2026-01-01"), topic("2", "Ailo • Phone Use"), topic("3", "Équipe")];
  assert.equal(findTopic(topics, "ailo phone use")?.id, "2");
  assert.equal(findTopic(topics, "Ailo • Phone Use")?.id, "2");
  assert.equal(findTopic(topics, "equipe")?.id, "3");
  assert.equal(findTopic(topics, "#key-1")?.id, "1");
  assert.equal(findTopic(topics, "3")?.id, "3");
  assert.equal(findTopic(topics, "phone"), undefined);
  assert.equal(findTopic(topics, "•"), undefined);
});
