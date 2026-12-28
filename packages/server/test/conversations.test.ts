import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import test, { type TestContext } from "node:test";
import type { Agent, AgentTool, Conversation, Message, Topic } from "@consilium/core";
import { createApp } from "../src/app.js";
import { createAntigravityConversations } from "../src/conversations/antigravityConversations.js";
import { createCodexConversations } from "../src/conversations/codexConversations.js";
import { createClaudeConversations } from "../src/conversations/claudeConversations.js";
import { ConversationOpenError, type ConversationTool } from "../src/conversations/conversationTool.js";
import { ConsiliumStore } from "../src/store.js";

const temporaryDirectory = async (context: TestContext, settle?: () => Promise<unknown>) => {
  const directory = await mkdtemp(join(tmpdir(), "consilium-conversations-"));
  context.after(async () => {
    await settle?.();
    await rm(directory, { recursive: true, force: true });
  });
  return directory;
};

const absent: ConversationTool = {
  list: async () => { throw new Error("Unreadable"); },
  isOpen: async () => false,
  models: async () => undefined,
  ask: async () => { throw new Error("Absent"); },
  start: async () => { throw new Error("Absent"); },
};

const setUp = async (context: TestContext, tool: Partial<ConversationTool> = {}) => {
  const directory = await temporaryDirectory(context, async () => {
    // The answer is visible before its agent is at rest: wait for that, then for the last write.
    await until(async () => (await store.listAgents()).every(({ status }) => status !== "working"));
    await store.createTopic({ title: "Last write" });
  });
  const file = join(directory, "consilium.json");
  const store = new ConsiliumStore(file);
  const conversation: Conversation = { tool: "claude", id: randomUUID(), title: "Plugin", cwd: directory, updatedAt: new Date().toISOString(), open: false };
  const prompts: string[] = [];
  const claude: ConversationTool = {
    list: async () => [conversation],
    isOpen: async () => false,
    models: async () => [{ id: "opus", name: "Opus", efforts: ["low", "high", "max"] }, { id: "haiku", name: "Haiku", efforts: ["low", "high"] }, { id: "plain", name: "Plain", efforts: [] }],
    start: absent.start,
    ask: async (_conversation, prompt) => { prompts.push(prompt); return "Done with @vous and @stranger"; },
    ...tool,
  };
  const app = createApp(store, { conversationTools: { claude, codex: absent, antigravity: absent }, pickFolder: async () => directory });
  const call = async <T>(path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await app.request(`http://consilium.test/api${path}`, body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as T };
  };
  const setEffort = async (effort: string | null, agentId = "plugin") => (await app.request(`http://consilium.test/api/conversations/agents/${agentId}`, { method: "PATCH", body: JSON.stringify({ effort }) })).status;
  const topic = (await call<Topic>("/topics", { title: "Release" })).body;
  const seat = (agentId = "plugin") => call<Topic>("/conversations", { topicId: topic.id, tool: "claude", conversationId: conversation.id, agentId, name: "Plugin" });
  const create = (values: object = {}) => call<Topic>("/conversations/new", { topicId: topic.id, tool: "claude", agentId: "plugin", name: "Plugin", cwd: directory, model: "opus", effort: "max", ...values });
  const say = (body: string, headers?: Record<string, string>) => call<Message>(`/topics/${topic.id}/messages`, { authorId: "human", authorName: "Vous", authorKind: "human", body }, headers);
  const messages = async () => (await store.listMessages(topic.id));
  const until = async (condition: () => Promise<boolean> | boolean) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail("Condition not reached");
  };
  const agent = async () => (await store.listAgents()).find(({ id }) => id === "plugin") as Agent;
  return { app, store, file, call, topic, seat, create, setEffort, say, messages, until, agent, prompts, conversation };
};

test("a conversation that can only be invited is never called", async (context) => {
  const { seat, conversation } = await setUp(context);
  conversation.inviteOnly = true;
  assert.equal((await seat()).status, 404);
});

test("a seated conversation answers the user, then rests", async (context) => {
  const { seat, say, messages, until, agent, prompts, topic } = await setUp(context);
  assert.deepEqual((await seat()).body.participantIds, ["plugin"]);
  await say("Nothing for anyone in particular");
  await say("@plugin where are we?");
  await until(async () => (await messages()).length === 3);
  const answer = (await messages()).at(-1)!;
  assert.equal(answer.authorId, "plugin");
  assert.equal(answer.body, "Done with @vous and stranger");
  assert.match(prompts[0], /Nothing for anyone in particular[\s\S]*where are we\?/);
  await until(async () => (await agent()).status === "listening");

  await say("@all thanks");
  await until(() => prompts.length === 2);
  assert.doesNotMatch(prompts[1], /where are we\?/);
  assert.equal(topic.title, "Release");
});

test("another agent never wakes a conversation", async (context) => {
  const { store, seat, topic, prompts } = await setUp(context);
  await seat();
  await store.addMessage({ topicId: topic.id, authorId: "codex", authorName: "Codex", authorKind: "agent", body: "@plugin hello", attachments: [] });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(prompts.length, 0);
});

test("messages sent during an answer are handled together afterwards", async (context) => {
  const prompts: string[] = [];
  let release = () => undefined as void;
  const { seat, say, until, agent } = await setUp(context, {
    ask: (_conversation, prompt) => { prompts.push(prompt); return new Promise((resolve) => { release = () => resolve("ok"); }); },
  });
  await seat();
  await say("@plugin one");
  await until(() => prompts.length === 1);
  assert.equal((await agent()).status, "working");
  await say("@plugin two");
  await say("@plugin three");
  release();
  await until(() => prompts.length === 2);
  release();
  await until(async () => (await agent()).status === "listening");
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /two[\s\S]*three/);
  assert.doesNotMatch(prompts[1], /@plugin one/);
});

test("an open conversation is left alone, and a failure is told", async (context) => {
  let open = true;
  const { seat, say, messages, until } = await setUp(context, { isOpen: async () => open, ask: async () => { throw new Error("Please sign in"); } });
  await seat();
  await say("@plugin hello");
  await until(async () => (await messages()).length === 2);
  assert.equal((await messages()).at(-1)!.notice?.code, "conversation-open");
  open = false;
  await say("@plugin again");
  await until(async () => (await messages()).length === 4);
  assert.deepEqual((await messages()).at(-1)!.notice, { code: "conversation-failed", agentName: "Plugin", detail: "Please sign in" });
});

test("disconnecting stops the answer; writing to the conversation brings it back", async (context) => {
  let calls = 0;
  let stopped = false;
  const { store, seat, say, messages, until, agent } = await setUp(context, {
    ask: (_conversation, _prompt, signal) => {
      calls += 1;
      if (calls > 1) return Promise.resolve("back");
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => { stopped = true; reject(new Error("stopped")); }));
    },
  });
  await seat();
  await say("@plugin hello");
  await until(() => calls === 1);
  await store.disconnectAgent("plugin");
  await until(() => stopped);
  assert.equal((await agent()).status, "offline");
  await say("@all anyone?");
  assert.equal((await messages()).length, 2);
  await say("@plugin come back");
  await until(async () => (await messages()).at(-1)!.body === "back");
});

test("a remote access can neither list, seat nor wake a conversation", async (context) => {
  const { seat, say, call, messages, until, prompts } = await setUp(context);
  // The tools that cannot be read do not hide the others.
  assert.equal((await call<Conversation[]>("/conversations")).body.length, 1);
  const remote = { "x-consilium-remote": "1" };
  assert.equal((await call("/conversations", undefined, remote)).status, 403);
  assert.equal((await call("/conversations", {}, remote)).status, 403);
  assert.equal((await call("/conversations/tools", undefined, remote)).status, 403);
  assert.equal((await call("/conversations/new", {}, remote)).status, 403);
  assert.equal((await call("/conversations/folder", {}, remote)).status, 403);
  assert.equal((await call("/conversations/folder", {}, { origin: "https://elsewhere.test" })).status, 403);
  await seat();
  await say("@plugin hello", remote);
  await until(async () => (await messages()).length === 2);
  assert.equal((await messages()).at(-1)!.notice?.code, "conversation-remote");
  assert.equal(prompts.length, 0);
});

test("a name belongs to one agent, and a connected process takes it over", async (context) => {
  const { store, seat, agent, file } = await setUp(context);
  await store.registerAgent({ id: "codex", name: "Codex", status: "online" });
  assert.equal((await seat("codex")).status, 409);
  assert.equal((await seat("all")).status, 409);
  assert.equal((await seat()).status, 201);
  assert.equal((await seat("other")).status, 409);
  assert.equal((await new ConsiliumStore(file).getAgent("plugin"))?.conversation?.title, "Plugin");
  await store.registerAgent({ id: "plugin", name: "Plugin", sessionId: "live", claimSession: true, status: "listening" });
  assert.equal((await agent()).conversation, undefined);
});

test("a new agent gets its conversation with the first message, then goes on with it", async (context) => {
  const id = randomUUID();
  const starts: Array<{ conversation: object; prompt: string }> = [];
  const asked: Array<{ id: string; model?: string; effort?: string }> = [];
  let opened = 0;
  let failing = true;
  const { store, create, say, messages, until, agent, conversation, topic, file } = await setUp(context, {
    isOpen: async () => { opened += 1; return false; },
    start: async (values, prompt) => {
      starts.push({ conversation: values, prompt });
      if (failing) throw new Error("Please sign in");
      return { id, answer: "Hello" };
    },
    ask: async (values, prompt) => { asked.push(values); assert.doesNotMatch(prompt, /first question/); return "Again"; },
  });
  // An earlier agent with the same name does not hide what was said before.
  await say("Some context");
  await store.addMessage({ topicId: topic.id, authorId: "plugin", authorName: "Plugin", authorKind: "agent", body: "Old one", attachments: [] });
  assert.ok((await create()).body.participantIds.includes("plugin"));
  assert.equal((await agent()).conversation?.fresh, true);
  assert.equal(starts.length, 0);

  await say("@plugin first question");
  await until(async () => (await messages()).at(-1)!.notice?.code === "conversation-failed");
  await until(async () => (await agent()).status === "listening");
  assert.equal((await agent()).conversation?.fresh, true);
  failing = false;
  await say("@plugin are you there?");
  await until(async () => (await messages()).at(-1)!.body === "Hello");
  await until(async () => (await agent()).status === "listening");
  assert.deepEqual(starts[1].conversation, { name: "plugin", cwd: conversation.cwd, model: "opus", effort: "max" });
  assert.match(starts[1].prompt, /Some context[\s\S]*first question[\s\S]*are you there/);
  assert.equal(opened, 0);
  assert.deepEqual((await new ConsiliumStore(file).getAgent("plugin"))?.conversation, { tool: "claude", id, title: "Plugin", cwd: conversation.cwd, model: "opus", effort: "max" });

  await say("@plugin and now?");
  await until(async () => (await messages()).at(-1)!.body === "Again");
  assert.equal(asked[0].id, id);
  assert.equal(asked[0].model, "opus");
  assert.equal(asked[0].effort, "max");
  assert.equal(opened, 1);
});

test("the reasoning level of a seated conversation can change, and counts from its next answer", async (context) => {
  const asked: Array<string | undefined> = [];
  const { store, seat, create, setEffort, say, until, agent } = await setUp(context, { ask: async ({ effort }) => { asked.push(effort); return "ok"; } });
  await seat();
  assert.equal(await setEffort("max"), 404);
  assert.equal(await setEffort("high"), 200);
  await say("@plugin one");
  await until(() => asked.length === 1);
  await until(async () => (await agent()).status === "listening");
  assert.equal(await setEffort(null), 200);
  await say("@plugin two");
  await until(() => asked.length === 2);
  assert.deepEqual(asked, ["high", undefined]);

  await create({ agentId: "fresh", effort: undefined });
  assert.equal(await setEffort("max", "fresh"), 200);
  assert.equal((await store.getAgent("fresh"))?.conversation?.effort, "max");
  await store.registerAgent({ id: "codex", name: "Codex", status: "online" });
  assert.equal(await setEffort(null, "codex"), 404);
});

test("a new agent needs an installed tool, a real folder, a listed model and a free name", async (context) => {
  const { store, create, call, conversation } = await setUp(context);
  const [claude, ...others] = (await call<AgentTool[]>("/conversations/tools")).body;
  assert.equal(others.length, 0);
  assert.deepEqual(claude.models.map(({ id }) => id), ["opus", "haiku", "plain"]);
  // For the default model, whichever it is.
  assert.deepEqual(claude.efforts, ["low", "high"]);
  assert.deepEqual((await call("/conversations/folder", {}, { origin: "http://localhost:5173" })).body, { path: conversation.cwd });
  await store.registerAgent({ id: "codex", name: "Codex", status: "online" });
  assert.equal((await create({ tool: "codex" })).status, 404);
  assert.equal((await create({ model: "other" })).status, 404);
  for (const model of ["haiku", "plain", undefined]) assert.equal((await create({ model })).status, 404);
  for (const cwd of [join(conversation.cwd, "gone"), join(conversation.cwd, "consilium.json"), "relative"]) assert.equal((await create({ cwd })).status, 422);
  assert.equal((await create({ agentId: "codex" })).status, 409);
  assert.equal((await create({ model: undefined, effort: "high" })).status, 201);
});

test("Claude conversations are read from both ends of their files, and asked for reading only", async (context) => {
  const directory = await temporaryDirectory(context);
  const folder = join(directory, "projects", "project");
  await mkdir(folder, { recursive: true });
  const write = async (id: string, minutes: number, lines: object[]) => {
    const path = join(folder, `${id}.jsonl`);
    await writeFile(path, lines.map((line) => JSON.stringify(line)).join("\n"));
    await utimes(path, minutes * 60, minutes * 60);
  };
  const [titled, untitled, automated, orphan] = Array.from({ length: 4 }, () => randomUUID());
  await write(titled, 2, [
    { type: "user", cwd: directory, entrypoint: "cli", message: { content: "Hello" } },
    { type: "attachment", text: "x".repeat(300_000) },
    { type: "assistant", message: { model: "claude-opus-5-6" } },
    { type: "custom-title", customTitle: "My title" },
  ]);
  await write(untitled, 3, [{ type: "user", cwd: directory, entrypoint: "claude-desktop", message: { content: [{ type: "text", text: "Fix the build\nplease" }] } }, { type: "user", entrypoint: "sdk-cli", message: { content: "Called" } }]);
  await write(automated, 4, [{ type: "user", cwd: directory, entrypoint: "sdk-cli", message: { content: "Robot" } }]);
  await write(orphan, 5, [{ type: "user", cwd: join(directory, "gone"), message: { content: "Lost" } }]);

  const runs: Array<{ args: string[]; cwd?: string; input?: string }> = [];
  const claude = createClaudeConversations(directory, async (args, { cwd, input }) => {
    runs.push({ args, cwd, input });
    return args[0] === "agents" ? JSON.stringify([{ sessionId: untitled }]) : JSON.stringify({ is_error: false, result: " Answer " });
  });
  assert.deepEqual((await claude.list()).map(({ id, title, open }) => ({ id, title, open })), [
    { id: untitled, title: "Fix the build", open: true },
    { id: titled, title: "My title", open: false },
  ]);
  assert.equal(await claude.isOpen(titled), false);
  assert.equal(await claude.ask({ id: titled, cwd: directory }, "Question", new AbortController().signal), "Answer");
  const { args, cwd, input } = runs.at(-1)!;
  assert.equal(cwd, directory);
  assert.equal(input, "Question");
  for (const expected of [["--resume", titled], ["--tools", "Read,Grep,Glob"], ["--permission-prompts", "none"], ["--model", "claude-opus-5-6"]]) {
    assert.equal(args[args.indexOf(expected[0]) + 1], expected[1]);
  }
  assert.ok(args.includes("--restricted") && args.includes("--strict-mcp-config"));

  assert.ok((await claude.models())?.some(({ id }) => id === "haiku"));
  const created = await claude.start({ name: "reviewer", cwd: directory, model: "haiku", effort: "low" }, "First", new AbortController().signal);
  assert.equal(created.answer, "Answer");
  const start = runs.at(-1)!;
  assert.equal(start.input, "First");
  for (const expected of [["--session-id", created.id], ["--name", "reviewer"], ["--tools", "Read,Grep,Glob"], ["--permission-prompts", "none"], ["--model", "haiku"], ["--effort", "low"]]) {
    assert.equal(start.args[start.args.indexOf(expected[0]) + 1], expected[1]);
  }
  assert.ok(start.args.includes("--restricted") && start.args.includes("--strict-mcp-config") && !start.args.includes("--resume"));
});

test("a tool that finds its conversation in use gives the same notice", async (context) => {
  const { seat, say, messages, until } = await setUp(context, { ask: async () => { throw new ConversationOpenError("busy"); } });
  await seat();
  await say("@plugin hello");
  await until(async () => (await messages()).length === 2);
  assert.deepEqual((await messages()).at(-1)!.notice, { code: "conversation-open", agentName: "Plugin", tool: "claude" });
});

test("Codex conversations are listed without its helpers, and asked for reading only", async (context) => {
  const directory = await temporaryDirectory(context);
  const database = new DatabaseSync(join(directory, "state_5.sqlite"));
  database.exec("CREATE TABLE threads (id TEXT, rollout_path TEXT, updated_at INTEGER, source TEXT, thread_source TEXT, cwd TEXT, title TEXT, name TEXT, model TEXT, archived INTEGER)");
  const add = async (values: { source?: string; name?: string; archived?: number; time?: number; compressed?: boolean }) => {
    const id = randomUUID();
    const path = join(directory, `${id}.jsonl`);
    await writeFile(values.compressed ? `${path}.zst` : path, "");
    database.prepare("INSERT INTO threads VALUES (?, ?, ?, ?, 'user', ?, 'First request\nmore', ?, 'gpt-6.3-astra', ?)")
      .run(id, path, values.time ?? 1, values.source ?? "vscode", process.platform === "win32" ? `\\\\?\\${directory}` : directory, values.name ?? null, values.archived ?? 0);
    return id;
  };
  const named = await add({ name: "My thread", time: 3 });
  const compressed = await add({ time: 2, compressed: true });
  await add({ source: '{"subagent":{"other":"guardian"}}' });
  await add({ source: "exec" });
  await add({ archived: 1 });
  database.close();

  let output = '{"type":"item.completed","item":{"type":"agent_message","text":"Let me look"}}\n{"type":"item.completed","item":{"type":"agent_message","text":"Answer"}}\n{"type":"turn.completed"}';
  const runs: Array<{ args: string[]; cwd?: string; input?: string }> = [];
  const codex = createCodexConversations(directory, async (args, { cwd, input }) => {
    runs.push({ args, cwd, input });
    if (output.startsWith("Error")) throw new Error(`noise\n${output}`);
    return output;
  });
  assert.deepEqual((await codex.list()).map(({ tool, id, title, cwd }) => ({ tool, id, title, cwd })), [
    { tool: "codex", id: named, title: "My thread", cwd: directory },
    { tool: "codex", id: compressed, title: "First request", cwd: directory },
  ]);
  const ask = () => codex.ask({ id: named, cwd: directory }, "Question", new AbortController().signal);
  assert.equal(await ask(), "Answer");
  const { args, cwd, input } = runs[0];
  assert.equal(cwd, directory);
  assert.equal(input, "Question");
  assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
  assert.ok(args.includes("--ignore-user-config") && args.includes("approval_policy=never"));
  assert.deepEqual(args.slice(-4), ["resume", "--json", named, "-"]);

  assert.deepEqual(await codex.models(), []);
  await writeFile(join(directory, "models_cache.json"), JSON.stringify({ models: [{ slug: "gpt-6-luna", display_name: "GPT-6-Luna", visibility: "list", supported_reasoning_levels: [{ effort: "low" }, { effort: "persistent" }] }, { slug: "review", visibility: "hide" }] }));
  assert.deepEqual(await codex.models(), [{ id: "gpt-6-luna", name: "GPT-6-Luna", efforts: ["low"] }]);
  const start = () => codex.start({ name: "reviewer", cwd: directory, model: "gpt-6-luna", effort: "low" }, "First", new AbortController().signal);
  await assert.rejects(start, /which conversation/);
  const created = randomUUID();
  output = `{"type":"thread.started","thread_id":"${created}"}\n${output}`;
  assert.deepEqual(await start(), { id: created, answer: "Answer" });
  const startArgs = runs.at(-1)!.args;
  assert.equal(startArgs[startArgs.indexOf("--sandbox") + 1], "read-only");
  assert.ok(startArgs.includes("--ignore-user-config") && startArgs.includes("approval_policy=never") && !startArgs.includes("resume"));
  assert.deepEqual(startArgs.slice(-6), ["--model", "gpt-6-luna", "-c", "model_reasoning_effort=low", "--json", "-"]);

  output = "Error: thread/resume failed: thread already has an active writer";
  await assert.rejects(ask, ConversationOpenError);
  output = "Error: Please sign in";
  await assert.rejects(ask, { message: "Please sign in" });
});

test("Antigravity conversations are listed with the open ones, and those of its application can only be invited", async (context) => {
  const directory = await temporaryDirectory(context);
  const project = join(directory, "my project");
  await mkdir(project);
  const add = async (space: string, row: { title?: string; time: string; workspace?: string; depth?: number; origin?: string; steps?: number }, files: { archived?: boolean; loaded?: boolean } = {}) => {
    const root = join(directory, space);
    for (const folder of ["conversations", "annotations", "scratch"]) await mkdir(join(root, folder), { recursive: true });
    const database = new DatabaseSync(join(root, "conversation_summaries.db"));
    database.exec("CREATE TABLE IF NOT EXISTS conversation_summaries (conversation_id TEXT, title TEXT, preview TEXT, last_modified_time TEXT, workspace_uris TEXT, nesting_depth INTEGER, app_data_dir TEXT, step_count INTEGER)");
    const id = randomUUID();
    database.prepare("INSERT INTO conversation_summaries VALUES (?, ?, 'First request', ?, ?, ?, ?, ?)")
      .run(id, row.title ?? "", row.time, row.workspace ?? JSON.stringify([pathToFileURL(project).href]), row.depth ?? 0, row.origin ?? space, row.steps ?? 3);
    database.close();
    await writeFile(join(root, "conversations", `${id}.db`), "");
    if (files.loaded) await writeFile(join(root, "conversations", `${id}.db-wal`), "");
    if (files.archived) await writeFile(join(root, "annotations", `${id}.pbtxt`), "archived:true");
    return id;
  };
  const open = await add("antigravity-cli", { title: "On screen", time: "2026-12-27 16:34:33.5938932+00:00" }, { loaded: true });
  const free = await add("antigravity-cli", { time: "2026-12-26 10:00:00+00:00", workspace: "[]" });
  await add("antigravity-cli", { title: "Archived", time: "2026-12-25 10:00:00+00:00" }, { archived: true });
  await add("antigravity-cli", { title: "Helper", time: "2026-12-25 10:00:00+00:00", depth: 1 });
  await add("antigravity-cli", { title: "Empty", time: "2026-12-25 10:00:00+00:00", steps: 0 });
  await add("antigravity", { title: "Archived too", time: "2026-12-27 19:00:00+00:00" }, { archived: true });
  const application = await add("antigravity", { title: "Application", time: "2026-12-27 18:00:00+00:00" });
  await add("antigravity-cli", { title: "Mention", time: "2026-12-25 10:00:00+00:00", origin: "antigravity" });

  const antigravity = createAntigravityConversations({ space: join(directory, "antigravity-cli"), settingsDirectory: join(directory, "rules"), command: "agy" });
  assert.deepEqual((await antigravity.list()).map(({ id, title, cwd, open: isOpen, inviteOnly }) => ({ id, title, cwd, open: isOpen, inviteOnly })), [
    { id: application, title: "Application", cwd: project, open: false, inviteOnly: true },
    { id: open, title: "On screen", cwd: project, open: true, inviteOnly: undefined },
    { id: free, title: "First request", cwd: join(directory, "antigravity-cli", "scratch"), open: false, inviteOnly: undefined },
  ]);
  assert.equal(await antigravity.isOpen(open), true);
  assert.equal(await antigravity.isOpen(free), false);
  await assert.rejects(antigravity.ask({ id: application, cwd: project }, "Question", new AbortController().signal), /no longer exists/);
});

test("Antigravity is given its rules before anything else, and is stopped without them", async (context) => {
  const directory = await temporaryDirectory(context);
  const id = randomUUID();
  await mkdir(join(directory, "space", "conversations"), { recursive: true });
  await writeFile(join(directory, "space", "conversations", `${id}.db`), "");
  const script = join(directory, "agent.mjs");
  // A stand-in for the real program, which says what it was asked.
  await writeFile(script, `
    import { readFileSync } from "node:fs"; import { join } from "node:path"; import { createInterface } from "node:readline";
    const args = process.argv.slice(2);
    if (args[0] === "models") { process.stdout.write("Fetching available models...\\nnova-high\\tNova (High)\\nnova-low\\tNova (Low)\\nconductor\\tConductor (Nova)\\n"); process.exit(); }
    const chosen = [];
    const rules = JSON.parse(readFileSync(join(${JSON.stringify(directory)}, "space", args[2], "settings.json"), "utf8")).permissions.deny;
    const send = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
    const update = (value) => send({ method: "session/update", params: { update: value } });
    const say = (text) => update({ sessionUpdate: "agent_message_chunk", content: { text } });
    let mode;
    createInterface({ input: process.stdin }).on("line", (line) => {
      const { id, method, params, result } = JSON.parse(line);
      if (method === "session/new") { if (process.env.TEST_NO_RULES) process.stderr.write("Failed to load CLI settings, using defaults"); return send({ id, result: { sessionId: ${JSON.stringify(id)} } }); }
      if (method === "session/load") { say("Old answer"); if (process.env.TEST_NO_RULES) process.stderr.write("Failed to load CLI settings, using defaults"); }
      if (method === "session/set_config_option") chosen.push(params.configId + "=" + params.value);
      if (method !== "session/prompt" && method) return send({ id, result: {} });
      if (method) { mode = params.prompt[0].text; say("Let me look"); update({ sessionUpdate: "tool_call", kind: "read" });
        if (mode === "write") return update({ sessionUpdate: "tool_call_update", kind: "edit", status: "completed" });
        return send({ id: 99, method: "session/request_permission", params: { options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }] } }); }
      say("Answer " + result.outcome.optionId + " " + rules.includes("write_file(*)") + chosen.map((choice) => " " + choice).join("")); send({ id: 3 + chosen.length, result: {} });
    });
  `);
  const antigravity = createAntigravityConversations({ space: join(directory, "space"), settingsDirectory: join(directory, "rules"), command: process.execPath, commandArguments: [script] });
  const ask = (prompt: string) => antigravity.ask({ id, cwd: directory }, prompt, new AbortController().signal);
  assert.equal(await ask("read"), "Answer no true");
  await assert.rejects(ask("write"), /did not stay limited to reading/);
  const start = (prompt: string) => antigravity.start({ name: "reviewer", cwd: directory }, prompt, new AbortController().signal);
  assert.deepEqual(await start("read"), { id, answer: "Answer no true" });
  await assert.rejects(start("write"), /did not stay limited to reading/);
  const choices = { cwd: directory, model: "nova", effort: "low" };
  assert.deepEqual(await antigravity.start({ name: "reviewer", ...choices }, "read", new AbortController().signal), { id, answer: "Answer no true model=nova thought_level=low" });
  assert.equal(await antigravity.ask({ id, ...choices }, "read", new AbortController().signal), "Answer no true model=nova thought_level=low");
  assert.deepEqual(await antigravity.models(), [{ id: "nova", name: "Nova", efforts: ["low", "high"] }, { id: "conductor", name: "Conductor (Nova)", efforts: [] }]);
  process.env.TEST_NO_RULES = "1";
  context.after(() => { delete process.env.TEST_NO_RULES; });
  await assert.rejects(ask("read"), /could not be limited to reading/);
  await assert.rejects(start("read"), /could not be limited to reading/);
});

test("the table tells when a seated conversation is open in its own tool", async (context) => {
  let open = false;
  const { app, store, seat, agent, until } = await setUp(context, { isOpen: async () => open });
  await seat();
  assert.equal((await agent()).conversation?.open, undefined);
  open = true;
  const events = await app.request("http://consilium.test/api/events");
  await until(async () => (await agent()).conversation?.open === true);
  await events.body?.cancel();
  await store.setConversationOpen("plugin", false);
  assert.equal((await agent()).conversation?.open, undefined);
});
