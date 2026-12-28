import assert from "node:assert/strict";
import test from "node:test";
import type { Agent, AuthorizationRequest, ConsiliumTask, Message } from "@consilium/core";
import { agentIdentity } from "../src/features/round-table/components/AgentToken/agentIdentity";
import { exchangeSteps, seatLabel, tableGeometry, textScale } from "../src/features/round-table/components/TableStage/tableGeometry";
import { agentMood, centerTask, citedAgents, messageExchanges } from "../src/features/round-table/components/TableStage/tableMoods";

const agent = (input: Partial<Agent>) => ({ id: "codex", name: "Codex", status: "listening", ...input }) as Agent;
const task = (input: Partial<ConsiliumTask>) => ({ id: "t", title: "T", status: "running", assignedAgentId: "codex", approvals: [], updatedAt: "2026-01-01", ...input }) as ConsiliumTask;
const message = (input: Partial<Message>) => ({ id: "m", authorId: "claude", authorKind: "agent", mentions: [], ...input }) as Message;

test("an agent keeps its shape and colour whatever the case of its id", () => {
  assert.deepEqual(agentIdentity("Relecteur"), agentIdentity("relecteur"));
  assert.equal(agentIdentity("constructor").color.startsWith("#"), true);
});

test("a pending decision comes before work, and work in another topic is not shown as thinking", () => {
  const request = { status: "pending", requestedBy: "Codex" } as AuthorizationRequest;
  const working = agent({ status: "working", activeTopicId: "a" });
  assert.equal(agentMood(working, "a", [], [request]), "waiting");
  assert.equal(agentMood(working, "a", [task({})], []), "thinking");
  assert.equal(agentMood(working, "b", [], []), "idle");
  assert.equal(agentMood(agent({}), "a", [task({})], []), "working");
  assert.equal(agentMood(agent({ status: "offline" }), "a", [task({})], [request]), "offline");
  const conversation = { tool: "claude", id: "c", title: "C", cwd: "/", open: true } as const;
  assert.equal(agentMood(agent({ conversation }), "a", [], []), "offline");
  assert.equal(agentMood(agent({ conversation, status: "working", activeTopicId: "a" }), "a", [], []), "thinking");
});

test("the centre shows the running task, then a failure, and forgets a success", () => {
  assert.equal(centerTask([task({ id: "1", status: "pending" }), task({ id: "2" })])?.id, "2");
  assert.equal(centerTask([task({ status: "failed" })])?.status, "failed");
  assert.equal(centerTask([task({ status: "failed" }), task({ id: "2", status: "completed", updatedAt: "2026-01-02" })]), undefined);
});

test("exchanges only link people seated at the table", () => {
  assert.deepEqual(messageExchanges(message({ mentions: ["codex", "vous", "absent"] }), ["claude", "Codex"]).map(({ from, to }) => [from, to]), [["claude", "codex"]]);
  assert.equal(messageExchanges(message({ authorKind: "human", authorId: "human", mentions: ["all"] }), ["claude", "codex"]).length, 2);
  assert.equal(messageExchanges(message({ authorId: "absent", mentions: ["codex"] }), ["codex"]).length, 0);
});

test("a draft cites agents by id", () => {
  assert.deepEqual(citedAgents("Bonjour @Codex, et a@claude", ["codex", "claude"]), ["codex"]);
  assert.deepEqual(citedAgents("@tous", ["codex", "claude"]), ["codex", "claude"]);
});

test("every layout seats everyone, and an exchange starts and ends on its seats", () => {
  for (const layout of ["round", "rail", "arc"] as const) {
    const geometry = tableGeometry(layout, 9, 384);
    assert.equal(geometry.seats.length, 9);
    const [from, to] = [geometry.seats[0], geometry.seats[4]];
    const steps = exchangeSteps(geometry, from, to, 0);
    assert.ok(Math.hypot(steps[0].x - from.x, steps[0].y - from.y) < .01);
    assert.ok(Math.hypot(steps.at(-1)!.x - to.x, steps.at(-1)!.y - to.y) < .01);
  }
});

test("names stay off the table and inside the stage, however many are seated", () => {
  for (let count = 2; count <= 14; count++) {
    for (const scale of [1, 1.4, 2.4]) {
      const stage = Math.round(384 * scale);
      const line = 18 * textScale(scale);
      const geometry = tableGeometry("round", count, stage, scale);
      for (const place of geometry.seats) {
        const { left, width, above, lines } = seatLabel(geometry, place, (count > 8 ? 72 : 110) * scale);
        const [x1, x2] = [place.x + left, place.x + left + width];
        const y1 = place.y + (above ? -28 * scale - (lines + 1) * line : 28 * scale);
        const nearest = (value: number, start: number, end: number) => Math.max(start, Math.min(value, end)) - value;
        const distance = Math.hypot(nearest(geometry.center.x, x1, x2), nearest(geometry.center.y, y1, y1 + (lines + 1) * line));
        assert.ok(x1 >= 0 && x2 <= stage && width >= 50, `${count} seats, width ${width}`);
        assert.ok(distance >= geometry.felt + 9, `${count} seats, ${distance} from the centre`);
      }
    }
  }
});
