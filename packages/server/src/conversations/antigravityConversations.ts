import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import type { AgentModel, Conversation } from "@consilium/core";
import { findCommand, runCommand, startCommand } from "./command.js";
import { conversationAnswerTimeoutMs, conversationId, conversationListLimit, firstLine, type ConversationChoices, type ConversationTool } from "./conversationTool.js";
import { readRows, textOf } from "./sqlite.js";

/** Antigravity writes in the project without asking: only rules can forbid it. They win over everything else. */
const readOnlySettings = JSON.stringify({ permissions: { deny: ["write_file(*)", "edit_file(*)", "command(*)", "unsandboxed(*)", "mcp(*/*)", "execute_url(*)"] } }, null, 2);
const changingKinds = new Set(["edit", "delete", "move", "execute"]);

interface RpcMessage {
  id?: number; method?: string; result?: unknown; error?: { message?: string };
  params?: { update?: { sessionUpdate?: string; kind?: string; status?: string; content?: { text?: string } }; options?: Array<{ optionId: string; kind?: string }> };
}

const modelsFreshnessMs = 60 * 60_000;

/** Antigravity lists each model once per level: "gemini-x-low<tab>Gemini X (Low)". */
const readModels = (output: string) => {
  const models = new Map<string, AgentModel>();
  for (const line of output.split("\n")) {
    const [, id, effort, name] = /^([a-z][\w.-]*?)(?:-(low|medium|high|xhigh))?\t(.+?)\s*$/i.exec(line) ?? [];
    if (!id) continue;
    const model = models.get(id) ?? { id, name: effort ? name.replace(/ \([^)]*\)$/, "") : name, efforts: [] };
    if (effort) model.efforts.push(effort);
    models.set(id, model);
  }
  const order = ["low", "medium", "high", "xhigh"];
  return [...models.values()].map((model) => ({ ...model, efforts: order.filter((effort) => model.efforts.includes(effort)) }));
};

const folderOf = (workspaces: string) => {
  try {
    const [uri] = JSON.parse(workspaces) as string[];
    return uri ? fileURLToPath(uri) : undefined;
  } catch { return undefined; }
};

/** Antigravity locks the conversation on screen, and keeps a journal next to each one it has loaded. */
const isHeld = (space: string, id: string) => {
  if (existsSync(join(space, "conversations", `${id}.db-wal`))) return true;
  try {
    const file = openSync(join(space, "presence", `${id}.lock`), "r");
    try { readSync(file, Buffer.alloc(1), 0, 1, 0); } finally { closeSync(file); }
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ENOENT";
  }
};

interface AntigravityOptions { space?: string; applicationSpace?: string; settingsDirectory?: string; command?: string; commandArguments?: string[] }

export const createAntigravityConversations = ({
  // Only those of the command line can be called: Antigravity does not let another program resume the ones of its application.
  space = join(homedir(), ".gemini", "antigravity-cli"),
  applicationSpace = join(dirname(space), "antigravity"),
  settingsDirectory = join(process.env.CONSILIUM_DATA_DIR || join(homedir(), ".consilium"), "antigravity"),
  // Elsewhere, its locks cannot be read: nothing would tell that a conversation is open.
  command = process.platform === "win32" ? findCommand("agy", [join(process.env.LOCALAPPDATA || "", "agy", "bin")]) : undefined,
  commandArguments = [],
}: AntigravityOptions = {}): ConversationTool => {
  const exists = (id: string) => existsSync(join(space, "conversations", `${id}.db`));

  const readStored = async (space: string, inviteOnly: boolean) => {
    const rows = await readRows(join(space, "conversation_summaries.db"), "SELECT * FROM conversation_summaries ORDER BY last_modified_time DESC");
    const conversations = await Promise.all(rows.map(async (row): Promise<Conversation | undefined> => {
      const id = textOf(row.conversation_id);
      // Its index also mentions the conversations of the application, and those of its helpers.
      if (textOf(row.app_data_dir) !== basename(space) || Number(row.nesting_depth) > 0 || !conversationId.test(id)) return undefined;
      // Opened, but nothing was ever said in it.
      if (Number(row.step_count) === 0) return undefined;
      const cwd = folderOf(textOf(row.workspace_uris)) ?? join(space, "scratch");
      if (!inviteOnly && (!exists(id) || !existsSync(cwd))) return undefined;
      const annotations = await readFile(join(space, "annotations", `${id}.pbtxt`), "utf8").catch(() => "");
      if (/\barchived:\s*true\b/.test(annotations)) return undefined;
      const updatedAt = new Date(textOf(row.last_modified_time).replace(" ", "T"));
      if (Number.isNaN(updatedAt.getTime())) return undefined;
      return {
        tool: "antigravity", id, cwd, updatedAt: updatedAt.toISOString(), open: !inviteOnly && isHeld(space, id), ...(inviteOnly ? { inviteOnly } : {}),
        title: firstLine(textOf(row.title)) || firstLine(textOf(row.preview)) || basename(cwd),
      };
    }));
    return conversations.filter((conversation) => conversation !== undefined);
  };

  let knownModels: { at: number; models: AgentModel[] } | undefined;

  /** The place of the rules, as Antigravity wants it: relative to its own folder. */
  const writeReadOnlySettings = async () => {
    const path = relative(space, settingsDirectory);
    if (isAbsolute(path) || resolve(space, path) !== resolve(settingsDirectory)) throw new Error("Antigravity cannot be limited to reading from this folder");
    await mkdir(settingsDirectory, { recursive: true });
    await writeFile(join(settingsDirectory, "settings.json"), readOnlySettings, "utf8");
    return path;
  };

  /** Goes on with a conversation, or creates one when there is no identifier. */
  const answerFrom = async (id: string | undefined, { cwd, model, effort }: ConversationChoices, prompt: string, signal: AbortSignal) => {
    if (!command) throw new Error("Antigravity was not found on this computer");
    if (!existsSync(cwd)) throw new Error("The folder of this conversation no longer exists");
    const settings = await writeReadOnlySettings();
    signal.throwIfAborted();

    return new Promise<{ id: string; answer: string }>((resolveAnswer, reject) => {
      const { child, stop } = startCommand(command, [...commandArguments, "acp", "--cli_dir_name", settings], cwd);
      const pending = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();
      let requests = 0;
      let answer = "";
      let answering = false;
      let journal = "";
      let done = false;

      const finish = (settle: () => void) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        // Closing its input lets it put its files away; it is only stopped if it does not.
        child.stdin.end();
        const leaving = setTimeout(stop, 5_000);
        const left = () => { clearTimeout(leaving); settle(); };
        if (child.exitCode !== null || child.signalCode !== null || !child.pid) left();
        else child.once("close", left);
      };
      const fail = (error: Error) => finish(() => reject(error));
      const failNow = (error: Error) => { stop(); fail(error); };
      const abort = () => failNow(new Error("Stopped"));
      const timer = setTimeout(() => failNow(new Error("No answer in time")), conversationAnswerTimeoutMs);
      signal.addEventListener("abort", abort, { once: true });

      const send = (message: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
      const call = (method: string, params: object) => new Promise<unknown>((resolveCall, rejectCall) => {
        pending.set(++requests, { resolve: resolveCall, reject: rejectCall });
        send({ id: requests, method, params });
      });

      child.on("error", fail);
      child.on("close", () => fail(new Error("Antigravity stopped before answering")));
      child.stderr.setEncoding("utf8").on("data", (chunk) => { journal = (journal + chunk).slice(-50_000); });
      createInterface({ input: child.stdout }).on("line", (line) => {
        let message: RpcMessage;
        try { message = JSON.parse(line) as RpcMessage; } catch { return; }
        const { id: messageId, method, params, error } = message;
        if (messageId !== undefined && method) {
          const refusal = params?.options?.find(({ kind }) => kind === "reject_once");
          send(method === "session/request_permission"
            ? { id: messageId, result: { outcome: refusal ? { outcome: "selected", optionId: refusal.optionId } : { outcome: "cancelled" } } }
            : { id: messageId, error: { code: -32601, message: "Not available" } });
        } else if (messageId !== undefined) {
          if (error) pending.get(messageId)?.reject(new Error(error.message || "Antigravity refused the request"));
          else pending.get(messageId)?.resolve(message.result);
          pending.delete(messageId);
        } else if (answering) {
          const update = params?.update;
          if (update?.sessionUpdate === "agent_message_chunk") answer += update.content?.text ?? "";
          // What it writes before using a tool is not its answer.
          else if (update?.sessionUpdate === "tool_call") answer = "";
          if (update?.status === "completed" && changingKinds.has(update.kind ?? "")) failNow(new Error("Antigravity did not stay limited to reading: it was stopped"));
        }
      });

      void (async () => {
        await call("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "consilium", version: "1" } });
        const created = id ? undefined : await call("session/new", { cwd, mcpServers: [] }) as { sessionId?: string } | undefined;
        if (id) await call("session/load", { sessionId: id, cwd, mcpServers: [] });
        const sessionId = id ?? created?.sessionId;
        if (!sessionId || !conversationId.test(sessionId)) throw new Error("Antigravity did not say which conversation it created");
        // Without its rules, Antigravity goes on with its usual rights. Its journal may arrive just after its answer.
        await new Promise((wait) => setTimeout(wait, 200));
        if (/Failed to load CLI settings|creating log file directory/.test(journal)) throw new Error("Antigravity could not be limited to reading: it was not called");
        // It forgets them each time the conversation is loaded.
        if (model) await call("session/set_config_option", { sessionId, configId: "model", value: model });
        if (effort) await call("session/set_config_option", { sessionId, configId: "thought_level", value: effort });
        answering = true;
        await call("session/prompt", { sessionId, prompt: [{ type: "text", text: prompt }] });
        if (!answer.trim()) throw new Error("Antigravity gave no answer");
        finish(() => resolveAnswer({ id: sessionId, answer: answer.trim() }));
      })().catch(fail);
    });
  };

  return {
    async models() {
      if (!command) return undefined;
      if (!knownModels || Date.now() - knownModels.at > modelsFreshnessMs) {
        // Without the list, its default model remains.
        const models = await runCommand(command, [...commandArguments, "models"], { timeoutMs: 15_000 }).then(readModels, () => []);
        if (!models.length) return [];
        knownModels = { at: Date.now(), models };
      }
      return knownModels.models;
    },
    async list() {
      const [callable, invitable] = await Promise.all([
        command ? readStored(space, false) : [],
        // The other ones remain useful if this index cannot be read.
        readStored(applicationSpace, true).catch((error: unknown) => { console.error(error); return []; }),
      ]);
      return [callable, invitable].flatMap((conversations) => conversations.slice(0, conversationListLimit)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async isOpen(id) {
      return exists(id) && isHeld(space, id);
    },
    async ask({ id, ...choices }, prompt, signal) {
      if (command && !exists(id)) throw new Error("This conversation no longer exists");
      return (await answerFrom(id, choices, prompt, signal)).answer;
    },
    start: ({ name: _name, ...choices }, prompt, signal) => answerFrom(undefined, choices, prompt, signal),
  };
};
