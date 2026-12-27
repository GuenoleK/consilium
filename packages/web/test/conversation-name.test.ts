import assert from "node:assert/strict";
import test from "node:test";
import { AGENT_ID_PATTERN } from "@consilium/core";
import { knownFolders } from "../src/features/round-table/components/NewAgentDialog/knownFolders";
import { mentionId, suggestName } from "../src/features/round-table/components/ConversationDialog/conversationName";

test("a conversation gets a short name and a free mention", () => {
  assert.equal(suggestName("  Plugin   Consilium "), "Plugin Consilium");
  assert.equal(suggestName("Refaire toute la partie visuelle de Consilium"), "Refaire toute la partie");
  assert.equal(mentionId("Dictée améliorée !", []), "dictee-amelioree");
  assert.equal(mentionId("Claude", [{ id: "claude" }, { id: "claude-2" }]), "claude-3");
  assert.equal(mentionId("all", []), "all-2");
  for (const name of ["", "日本語", "a".repeat(80), "--x--"]) assert.match(mentionId(name, [{ id: "a".repeat(29) }]), AGENT_ID_PATTERN);
});

test("known folders are listed once, and told apart when they share a name", () => {
  const folders = ["C:\\dev\\site", "c:\\dev\\site", "/home/me/old/app", "/home/me/new/app"].map((cwd) => ({ cwd }));
  assert.deepEqual(knownFolders(folders), [
    { path: "C:\\dev\\site", label: "site" },
    { path: "/home/me/old/app", label: "old/app" },
    { path: "/home/me/new/app", label: "new/app" },
  ]);
});
