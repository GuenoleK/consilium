import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConsiliumStore } from "../src/store.js";

test("a direct mention after a cursor remains visible with monotonic timestamps", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-listener-"));

  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const topic = (await store.listTopics())[0];
    const agentId = "codex-ailo-android";

    await store.registerAgent({
      id: agentId,
      name: "Codex Android",
      model: "test",
      sessionId: "session-1",
      claimSession: true,
      status: "listening",
    });
    await store.addParticipant(topic.id, agentId);

    const first = await store.addMessage({
      topicId: topic.id,
      authorId: "human",
      authorName: "Vous",
      authorKind: "human",
      body: "avant la mention",
      attachments: [],
    });
    const directMention = await store.addMessage({
      topicId: topic.id,
      authorId: "human",
      authorName: "Vous",
      authorKind: "human",
      body: `@${agentId}`,
      attachments: [],
    });
    const secondMention = await store.addMessage({
      topicId: topic.id,
      authorId: "human",
      authorName: "Vous",
      authorKind: "human",
      body: `@${agentId} deuxieme mention`,
      attachments: [],
    });

    const messagesSinceFirst = await store.listMessages(topic.id, first.createdAt);
    assert.deepEqual(messagesSinceFirst.map((message) => message.id), [directMention.id, secondMention.id]);
    assert.deepEqual(directMention.mentions, [agentId]);
    assert.ok(directMention.createdAt > first.createdAt);
    assert.ok(secondMention.createdAt > directMention.createdAt);

    const messagesSinceDirectMention = await store.listMessages(topic.id, directMention.createdAt);
    assert.deepEqual(messagesSinceDirectMention.map((message) => message.id), [secondMention.id]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("serializes concurrent snapshot persistence without losing agents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-persist-"));

  try {
    const filePath = join(directory, "consilium.json");
    const store = new ConsiliumStore(filePath);
    await store.listTopics();

    const outcomes = await Promise.allSettled(Array.from({ length: 24 }, (_, index) => store.registerAgent({
      id: `race-${index}`,
      name: `Race ${index}`,
      model: "test",
      sessionId: `session-${index}`,
      claimSession: true,
      status: "listening",
    })));

    assert.deepEqual(outcomes.filter((outcome) => outcome.status === "rejected"), []);
    const snapshot = JSON.parse(await readFile(filePath, "utf8")) as { agents: unknown[] };
    assert.equal(snapshot.agents.length, 24);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("does not let a fresh agent session displace the current owner", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-session-claim-"));

  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    await store.registerAgent({
      id: "expert",
      name: "Expert",
      model: "test",
      sessionId: "session-current",
      claimSession: true,
      status: "listening",
    });

    const rejectedClaim = await store.registerAgent({
      id: "expert",
      name: "Expert duplicate",
      model: "test",
      sessionId: "session-duplicate",
      claimSession: true,
      status: "listening",
    });
    assert.equal(rejectedClaim.sessionId, "session-current");
    assert.equal(rejectedClaim.name, "Expert");

    await store.disconnectAgent("expert", "session-current");
    const takeover = await store.registerAgent({
      id: "expert",
      name: "Expert reconnected",
      model: "test",
      sessionId: "session-reconnected",
      claimSession: true,
      status: "listening",
    });
    assert.equal(takeover.sessionId, "session-reconnected");
    assert.equal(takeover.name, "Expert reconnected");

    const forcedTakeover = await store.registerAgent({
      id: "expert",
      name: "Expert forced recovery",
      model: "test",
      sessionId: "session-forced",
      claimSession: true,
      takeover: true,
      status: "listening",
    });
    assert.equal(forcedTakeover.sessionId, "session-forced");
    assert.equal(forcedTakeover.name, "Expert forced recovery");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("code spans and fenced blocks never produce mentions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-code-mentions-"));

  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const topic = (await store.listTopics())[0];
    await store.registerAgent({ id: "claude", name: "Claude", model: "test", sessionId: "session-1", claimSession: true, status: "listening" });
    await store.addParticipant(topic.id, "claude");

    const message = await store.addMessage({
      topicId: topic.id,
      authorId: "claude",
      authorName: "Claude",
      authorKind: "agent",
      body: "Ajouter `@OptIn(ExperimentalApi::class)` puis :\n```kotlin\n@Composable\nfun Screen() {}\n```\n@vous c'est prêt.",
      attachments: [],
    });

    assert.deepEqual(message.mentions, ["vous"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("turning to a topic gives a seat at once, and never brings back an agent that the user removed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-seat-"));
  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const topic = await store.createTopic({ title: "Demo", description: "" });
    const announce = (activeTopicId?: string) => store.registerAgent({ id: "antigravity", name: "Antigravity", sessionId: "s", status: "listening", activeTopicId });
    const seated = async () => (await store.getTopic(topic.id))!.participantIds.includes("antigravity");
    await announce();
    assert.equal(await seated(), false);
    await announce(topic.id);
    assert.equal(await seated(), true);
    await store.removeParticipant(topic.id, "antigravity");
    await announce(topic.id);
    assert.equal(await seated(), false);
    await announce("deleted-topic");
    assert.equal(await seated(), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("an archived topic keeps everything, and comes back when the user writes in it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-archive-"));
  try {
    const store = new ConsiliumStore(join(directory, "consilium.json"));
    const { id, updatedAt } = await store.createTopic({ title: "Demo", description: "" });
    const post = (authorKind: "human" | "agent") => store.addMessage({ topicId: id, authorId: authorKind === "human" ? "human" : "codex", authorName: "Someone", authorKind, body: "Hello", attachments: [] });
    await store.setTopicArchived(id, true);
    assert.ok((await store.getTopic(id))!.archivedAt);
    assert.equal((await store.getTopic(id))!.updatedAt, updatedAt);
    await post("agent");
    assert.ok((await store.getTopic(id))!.archivedAt);
    await post("human");
    assert.equal((await store.getTopic(id))!.archivedAt, undefined);
    assert.equal((await store.listMessages(id)).length, 2);
    await store.setTopicArchived(id, true);
    await store.setTopicArchived(id, false);
    assert.equal((await store.getTopic(id))!.archivedAt, undefined);
    assert.equal(await store.setTopicArchived("unknown", true), undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
