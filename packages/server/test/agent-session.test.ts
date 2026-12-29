import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app.js";
import { ConsiliumStore } from "../src/store.js";

test("agent messages require the current registered session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-agent-session-"));

  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const topic = (await store.listTopics())[0];
    await store.registerAgent({
      id: "expert",
      name: "Expert",
      model: "test",
      sessionId: "session-current",
      claimSession: true,
      status: "listening",
    });
    const app = createApp(store);
    const request = (sessionId?: string) => app.request(new Request(`http://consilium.test/api/topics/${topic.id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        authorId: "expert",
        authorName: "Expert",
        authorKind: "agent",
        body: "@vous message de test",
        ...(sessionId ? { sessionId } : {}),
      }),
    }));

    assert.equal((await request("session-old")).status, 409);
    assert.equal((await request()).status, 409);
    assert.equal((await request("session-current")).status, 201);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the user can tell which messages reached an agent", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-agent-read-"));

  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const topic = (await store.listTopics())[0];
    const register = (sessionId: string) => store.registerAgent({ id: "expert", name: "Expert", sessionId, claimSession: true, takeover: true, status: "listening" });
    await register("first");
    const app = createApp(store);
    const read = async (readUpTo: string, sessionId: string, topicId = topic.id) => (await app.request(new Request("http://consilium.test/api/agents/expert/read", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topicId, readUpTo, sessionId }),
    }))).status;
    const readUpTo = async () => (await store.getAgent("expert"))?.readUpTo?.[topic.id];

    assert.equal(await read("2026-01-01T10:00:00.000Z", "first"), 200);
    await read("2026-01-01T09:00:00.000Z", "first");
    await read("2026-01-01T11:00:00.000Z", "replaced");
    assert.equal(await readUpTo(), "2026-01-01T10:00:00.000Z");
    assert.equal(await read("2026-01-01T11:00:00.000Z", "first", "unknown"), 404);

    await register("first");
    assert.equal(await readUpTo(), "2026-01-01T10:00:00.000Z");
    await register("second");
    assert.equal(await readUpTo(), undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
