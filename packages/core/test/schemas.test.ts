import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_ID_PATTERN,
  agentIdSchema,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_MB,
  MAX_MESSAGE_BODY_LENGTH,
  MAX_TOPIC_DESCRIPTION_LENGTH,
  MAX_TOPIC_TITLE_LENGTH,
} from "../src/index.js";

test("agentIdSchema normalizes valid ids and rejects invalid ones", () => {
  assert.equal(agentIdSchema.parse("  Claude_Code-1 "), "claude_code-1");
  assert.equal(agentIdSchema.parse("a"), "a");
  assert.equal(AGENT_ID_PATTERN.test("codex-1"), true);

  assert.throws(() => agentIdSchema.parse(""));
  assert.throws(() => agentIdSchema.parse("-leading-dash"));
  assert.throws(() => agentIdSchema.parse("has space"));
  assert.throws(() => agentIdSchema.parse("a".repeat(33)));
});

test("shared protocol limits are consistent", () => {
  assert.equal(MAX_ATTACHMENT_MB, 25);
  assert.equal(MAX_ATTACHMENT_BYTES, 25 * 1024 * 1024);
  assert.ok(MAX_TOPIC_TITLE_LENGTH > 0);
  assert.ok(MAX_TOPIC_DESCRIPTION_LENGTH > MAX_TOPIC_TITLE_LENGTH);
  assert.ok(MAX_MESSAGE_BODY_LENGTH >= 100_000);
});
