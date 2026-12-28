import assert from "node:assert/strict";
import test from "node:test";
import { fitPanel, PANEL_DEFAULT, PANEL_MIN, panelContent, panelMax, snapPanel } from "../src/features/round-table/panelLayout";

test("the panel may take everything but the topics and a narrow conversation", () => {
  assert.equal(panelMax(1864, false), 1228);
  assert.equal(panelMax(1864, true), 1484);
});

test("the panel stays between its two limits, and settles on its default width", () => {
  assert.equal(fitPanel(10, 700), PANEL_MIN);
  assert.equal(fitPanel(5000, 700), 700);
  assert.equal(snapPanel(PANEL_DEFAULT + 10, 700, PANEL_DEFAULT), PANEL_DEFAULT);
  assert.equal(snapPanel(PANEL_DEFAULT + 20, 700, PANEL_DEFAULT), PANEL_DEFAULT + 20);
});

test("the table never shrinks while the panel widens, and always fits in it", () => {
  assert.deepEqual(panelContent(PANEL_DEFAULT, 900), { table: { width: 384, scale: 1 }, beside: false });
  assert.deepEqual(panelContent(PANEL_MIN, 900), { table: { width: 324, scale: 1 }, beside: false });
  for (const height of [500, 720, 983, 1400]) {
    let previous = 0;
    for (let width = PANEL_MIN; width <= 2800; width += 4) {
      const { table, beside } = panelContent(width, height);
      assert.ok(table.width >= previous, `${width} x ${height}`);
      assert.ok(table.width + (beside ? 480 : 0) <= width - 16, `${width} x ${height}`);
      previous = table.width;
    }
    assert.equal(panelContent(2800, height).beside, true);
  }
});
