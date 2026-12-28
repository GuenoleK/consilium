import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";
import { ConsiliumStore } from "../src/store.js";

test("onError returns 400 on validation/JSON errors and 404 on missing topic", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-errors-"));
  try {
    const app = createApp(new ConsiliumStore(join(directory, "consilium.json")));

    const invalidJson = await app.request("http://consilium.test/api/topics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad",
    });
    assert.equal(invalidJson.status, 400);

    const emptyTitle = await app.request("http://consilium.test/api/topics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "   " }),
    });
    assert.equal(emptyTitle.status, 400);

    const missingTopicTask = await app.request("http://consilium.test/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topicId: "missing", title: "Task", requestedBy: "human" }),
    });
    assert.equal(missingTopicTask.status, 404);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("ensureLoaded throws instead of overwriting a corrupted consilium.json", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-corrupt-"));
  try {
    const filePath = join(directory, "consilium.json");
    await writeFile(filePath, "{not-valid-json", "utf8");
    const store = new ConsiliumStore(filePath);
    await assert.rejects(() => store.listTopics());
    assert.equal(await readFile(filePath, "utf8"), "{not-valid-json");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("pure presence heartbeat updates lastSeenAt without rewriting disk", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-heartbeat-"));
  try {
    const filePath = join(directory, "consilium.json");
    const store = new ConsiliumStore(filePath);
    await store.registerAgent({
      id: "claude",
      name: "Claude",
      model: "claude-sonnet",
      sessionId: "sess-1",
      claimSession: true,
      status: "listening",
    });

    const initialRaw = await readFile(filePath, "utf8");
    const initialPersisted = JSON.parse(initialRaw) as { agents: Array<{ lastSeenAt: string }> };
    await new Promise((resolve) => setTimeout(resolve, 25));

    const refreshed = await store.registerAgent({
      id: "claude",
      name: "Claude",
      model: "claude-sonnet",
      sessionId: "sess-1",
      claimSession: false,
      status: "listening",
    });
    assert.notEqual(refreshed.lastSeenAt, initialPersisted.agents[0].lastSeenAt);

    const afterHeartbeatRaw = await readFile(filePath, "utf8");
    assert.equal(afterHeartbeatRaw, initialRaw);

    await store.registerAgent({
      id: "claude",
      name: "Claude",
      model: "claude-sonnet",
      sessionId: "sess-1",
      claimSession: false,
      status: "working",
    });
    const afterStatusChange = JSON.parse(await readFile(filePath, "utf8")) as { agents: Array<{ status: string }> };
    assert.equal(afterStatusChange.agents[0].status, "working");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("supports topic updates, participant removal, search, attachment delete, and topic cleanup", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-features-"));
  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const app = createApp(store);
    const created = await (await app.request("http://consilium.test/api/topics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Architecture", description: "Initial" }),
    })).json() as { id: string; mentionKey: string };

    await store.registerAgent({
      id: "codex",
      name: "Codex",
      model: "gpt",
      sessionId: "sess-1",
      claimSession: true,
      status: "working",
      activeTopicId: created.id,
      activeTopicTitle: "Architecture",
    });
    await store.addParticipant(created.id, "codex");

    const updated = await (await app.request(`http://consilium.test/api/topics/${created.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Architecture v2", description: "Updated desc" }),
    })).json() as { title: string; description: string; mentionKey: string };
    assert.equal(updated.title, "Architecture v2");
    assert.equal(updated.description, "Updated desc");
    assert.equal(updated.mentionKey, "architecture-v2");
    assert.equal((await store.getAgent("codex"))?.activeTopicTitle, "Architecture v2");

    await app.request(`http://consilium.test/api/topics/${created.id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ authorId: "human", authorName: "Vous", authorKind: "human", body: "Needle in the haystack" }),
    });

    const search = await (await app.request("http://consilium.test/api/search?q=haystack")).json() as Array<{ topicTitle: string; message: { body: string } }>;
    assert.equal(search.length, 1);
    assert.equal(search[0].topicTitle, "Architecture v2");
    assert.match(search[0].message.body, /haystack/);

    const withoutCodex = await (await app.request(`http://consilium.test/api/topics/${created.id}/participants/codex`, {
      method: "DELETE",
    })).json() as { participantIds: string[] };
    assert.equal(withoutCodex.participantIds.includes("codex"), false);

    const form = new FormData();
    form.append("file", new File(["hello"], "note.txt", { type: "text/plain" }));
    const uploaded = await (await app.request(`http://consilium.test/api/topics/${created.id}/attachments`, {
      method: "POST",
      body: form,
    })).json() as { id: string };
    assert.equal((await app.request(`http://consilium.test/api/attachments/${uploaded.id}`, { method: "DELETE" })).status, 204);

    assert.equal((await app.request(`http://consilium.test/api/topics/${created.id}`, { method: "DELETE" })).status, 204);
    const codex = await store.getAgent("codex");
    assert.equal(codex?.activeTopicId, undefined);
    assert.equal(codex?.activeTopicTitle, undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("attachments enforce safe Content-Disposition and sandbox headers", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-attachments-sec-"));
  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const app = createApp(store);
    const topic = (await store.listTopics())[0];

    const upload = async (name: string, type: string, content: string) => {
      const form = new FormData();
      form.append("file", new File([content], name, { type }));
      const res = await app.request(`http://consilium.test/api/topics/${topic.id}/attachments`, { method: "POST", body: form });
      return (await res.json()) as { id: string };
    };

    const html = await upload("evil.html", "text/html", "<script>alert(1)</script>");
    const svg = await upload("icon.svg", "image/svg+xml", "<svg></svg>");
    const png = await upload("pic.png", "image/png", "PNG");

    const htmlResp = await app.request(`http://consilium.test/api/attachments/${html.id}`);
    assert.match(htmlResp.headers.get("content-disposition") || "", /^attachment;/);
    assert.equal(htmlResp.headers.get("x-content-type-options"), "nosniff");
    assert.match(htmlResp.headers.get("content-security-policy") || "", /sandbox/);

    const pageResp = await app.request(`http://consilium.test/api/attachments/${html.id}/page`);
    assert.equal(pageResp.status, 200);
    assert.match(await pageResp.text(), /:where\(html\) \{ scrollbar-width: thin/);
    const policy = pageResp.headers.get("content-security-policy") || "";
    assert.match(policy, /^sandbox allow-scripts allow-forms; default-src 'none'/);
    assert.doesNotMatch(policy, /allow-same-origin|connect-src|https?:/);
    assert.equal((await app.request(`http://consilium.test/api/attachments/${svg.id}/page`)).status, 404);

    const svgResp = await app.request(`http://consilium.test/api/attachments/${svg.id}`);
    assert.match(svgResp.headers.get("content-disposition") || "", /^attachment;/);

    const pngResp = await app.request(`http://consilium.test/api/attachments/${png.id}`);
    assert.match(pngResp.headers.get("content-disposition") || "", /^inline;/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("GET /api/events streams ready and update events when messages are posted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-sse-"));
  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const app = createApp(store);
    const topic = (await store.listTopics())[0];

    const controller = new AbortController();
    const sseResponse = await app.request("http://consilium.test/api/events", { signal: controller.signal });
    assert.equal(sseResponse.status, 200);
    assert.match(sseResponse.headers.get("content-type") || "", /text\/event-stream/);

    const reader = sseResponse.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    assert.match(decoder.decode(firstChunk.value), /event: ready/);

    await app.request(`http://consilium.test/api/topics/${topic.id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ authorId: "human", authorName: "Vous", authorKind: "human", body: "SSE ping" }),
    });

    let collected = "";
    for (let i = 0; i < 4; i += 1) {
      const chunk = await reader.read();
      if (chunk.done) break;
      collected += decoder.decode(chunk.value);
      if (collected.includes('"type":"messages"')) break;
    }
    assert.match(collected, /event: update/);
    assert.match(collected, /"type":"messages"/);
    controller.abort();
    await reader.cancel().catch(() => undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the site serves its manifest and icon with the types browsers expect", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-static-"));

  try {
    const staticDir = fileURLToPath(new URL("../../web/public", import.meta.url));
    const app = createApp(new ConsiliumStore(join(directory, "consilium.json")), { staticDir });
    const manifest = await app.request("/manifest.webmanifest");
    assert.match(manifest.headers.get("content-type") || "", /^application\/manifest\+json/);
    for (const icon of (await manifest.json()).icons) {
      const response = await app.request(icon.src);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), icon.type);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("deleting a topic also deletes the chosen agents that sit nowhere else, for good", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-delete-topic-"));
  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const app = createApp(store);
    const topic = await store.createTopic({ title: "Short lived", description: "" });
    const other = await store.createTopic({ title: "Other", description: "" });
    const register = (id: string, claimSession: boolean) => store.registerAgent({ id, name: id, sessionId: `${id}-session`, status: "listening", claimSession });
    for (const id of ["alone", "kept", "shared", "outsider"]) await register(id, true);
    for (const id of ["alone", "kept", "shared"]) await store.addParticipant(topic.id, id);
    await store.addParticipant(other.id, "shared");
    const ids = async () => (await store.listAgents()).map((agent) => agent.id).filter((id) => ["alone", "kept", "shared", "outsider"].includes(id));

    const invalid = await app.request(`http://consilium.test/api/topics/${topic.id}?agentId=not%20valid`, { method: "DELETE" });
    assert.equal(invalid.status, 400);

    const response = await app.request(`http://consilium.test/api/topics/${topic.id}?agentId=alone&agentId=shared&agentId=outsider`, { method: "DELETE" });
    assert.equal(response.status, 204);
    assert.deepEqual(await ids(), ["kept", "shared", "outsider"]);

    assert.equal((await register("alone", false)).status, "offline");
    assert.deepEqual(await ids(), ["kept", "shared", "outsider"], "a heartbeat does not bring a deleted agent back");
    await register("alone", true);
    assert.ok((await ids()).includes("alone"), "joining the table again does");

    await app.request(`http://consilium.test/api/topics/${other.id}`, { method: "DELETE" });
    assert.ok((await ids()).includes("shared"), "agents are kept unless asked");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
