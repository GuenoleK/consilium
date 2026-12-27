import assert from "node:assert/strict";
import test from "node:test";
import { createTranslator, detectLocale } from "../src/i18n/translate.js";
import { formatMessageDayLabel, localDayKey } from "../src/features/round-table/components/MessageList/groupMessageDates.js";

test("createTranslator resolves keys, interpolation, and plurals in EN and FR", () => {
  const en = createTranslator("en");
  const fr = createTranslator("fr");

  assert.equal(en("common.messageCount", { count: 1 }), "1 message");
  assert.equal(en("common.messageCount", { count: 3 }), "3 messages");
  assert.equal(fr("agentPanel.header.participants", { count: 1 }), "1 participant connected".replace("connected", "connecté"));
  assert.equal(fr("agentPanel.header.participants", { count: 2 }), "2 participants connectés");
  assert.equal(detectLocale(["de-DE", "fr-FR", "en-US"]), "fr");
  assert.equal(detectLocale(["es-ES"]), "en");
});

test("groupMessageDates formats today, yesterday, and older dates", () => {
  const now = new Date(2026, 9, 10, 15, 0, 0);
  const todayIso = new Date(2026, 9, 10, 9, 30, 0).toISOString();
  const yesterdayIso = new Date(2026, 9, 9, 21, 0, 0).toISOString();
  const olderSameYearIso = new Date(2026, 8, 15, 12, 0, 0).toISOString();
  const labels = { today: "Today", yesterday: "Yesterday" };

  assert.equal(formatMessageDayLabel(todayIso, now, "en", labels), "Today");
  assert.equal(formatMessageDayLabel(yesterdayIso, now, "en", labels), "Yesterday");
  assert.notEqual(localDayKey(todayIso), localDayKey(yesterdayIso));

  const olderLabel = formatMessageDayLabel(olderSameYearIso, now, "en", labels);
  assert.ok(olderLabel.includes("September") && olderLabel.includes("15"));
});
