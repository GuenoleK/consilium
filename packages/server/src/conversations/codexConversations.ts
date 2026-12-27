import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { Conversation } from "@consilium/core";
import { findCommand, runCommand, type Run } from "./command.js";
import { conversationAnswerTimeoutMs, conversationId, conversationListLimit, ConversationOpenError, firstLine, modelName, type ConversationChoices, type ConversationTool } from "./conversationTool.js";
import { readRows, textOf } from "./sqlite.js";

interface CodexEvent { type?: string; thread_id?: string; message?: string; error?: { message?: string }; item?: { type?: string; text?: string } }

interface CachedModel { slug?: string; display_name?: string; visibility?: string; supported_reasoning_levels?: Array<{ effort?: string }> }

const stateFile = /^state_(\d+)\.sqlite$/;

const runCodex = (): Run | undefined => {
  const command = findCommand("codex");
  return command ? (args, options) => runCommand(command, args, options) : undefined;
};

const readEvents = (output: string) => output.split("\n").flatMap((line): CodexEvent[] => {
  try { return [JSON.parse(line) as CodexEvent]; } catch { return []; }
});

const readAnswer = (events: CodexEvent[]) => {
  const failure = events.find(({ type }) => type === "turn.failed" || type === "error");
  const answer = events.findLast(({ type, item }) => type === "item.completed" && item?.type === "agent_message")?.item?.text?.trim();
  if (events.some(({ type }) => type === "turn.completed") && answer) return answer;
  throw new Error(failure?.error?.message || failure?.message || "Codex gave no answer");
};

export const createCodexConversations = (directory = process.env.CODEX_HOME || join(homedir(), ".codex"), run = runCodex()): ConversationTool => {
  const readStored = async () => {
    const versions = (await readdir(directory).catch(() => [] as string[])).flatMap((name) => stateFile.exec(name)?.[1] ?? []).map(Number);
    if (!versions.length) return [];
    const rows = await readRows(join(directory, `state_${Math.max(...versions)}.sqlite`), "SELECT * FROM threads WHERE archived = 0 ORDER BY updated_at DESC LIMIT 2000");
    return rows.flatMap((row) => {
      const id = textOf(row.id);
      const source = textOf(row.source);
      const cwd = textOf(row.cwd).replace(/^\\\\\?\\(?=[a-z]:)/i, "");
      // Reviews and helpers started by another conversation carry their origin as JSON; "exec" is an automated run.
      if (!conversationId.test(id) || source.startsWith("{") || source === "exec" || textOf(row.thread_source) === "subagent") return [];
      // Codex compresses the older ones.
      const file = textOf(row.rollout_path);
      if (!existsSync(cwd) || !(existsSync(file) || existsSync(`${file}.zst`))) return [];
      return [{
        id, cwd, model: textOf(row.model), updatedAt: new Date(Number(row.updated_at) * 1_000).toISOString(),
        title: firstLine(textOf(row.name)) || firstLine(textOf(row.title)) || firstLine(textOf(row.first_user_message)) || basename(cwd),
      }];
    }).slice(0, conversationListLimit);
  };

  const answerFrom = async (conversation: string[], { cwd, model, effort }: ConversationChoices, prompt: string, signal: AbortSignal) => {
    if (!run) throw new Error("Codex was not found on this computer");
    if (!existsSync(cwd)) throw new Error("The folder of this conversation no longer exists");
    try {
      // The user's settings are left out: they hold other tools and wider rights.
      const events = readEvents(await run([
        "exec", "--sandbox", "read-only", "--ignore-user-config", "--skip-git-repo-check",
        "-c", "approval_policy=never", "-c", "windows.sandbox=unelevated",
        ...(model && modelName.test(model) ? ["--model", model] : []),
        ...(effort && modelName.test(effort) ? ["-c", `model_reasoning_effort=${effort}`] : []),
        ...conversation, "-",
      ], { cwd, input: prompt, signal, timeoutMs: conversationAnswerTimeoutMs }));
      return { answer: readAnswer(events), id: events.find(({ type }) => type === "thread.started")?.thread_id };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("already has an active writer")) throw new ConversationOpenError(message);
      throw new Error(message.split("\n").findLast((line) => line.startsWith("Error: "))?.slice(7) ?? message);
    }
  };

  return {
    async models() {
      if (!run) return undefined;
      // The list Codex keeps for its own menu. Without it, its default model remains.
      const cache = await readFile(join(directory, "models_cache.json"), "utf8").then((text) => JSON.parse(text) as { models?: CachedModel[] }).catch(() => undefined);
      return (Array.isArray(cache?.models) ? cache.models : []).flatMap(({ slug, display_name, visibility, supported_reasoning_levels }) => {
        if (!slug || !modelName.test(slug) || visibility !== "list") return [];
        // The persistent level keeps working for hours: an agent at the table gives one answer, then rests.
        const efforts = (supported_reasoning_levels ?? []).flatMap(({ effort }) => effort && modelName.test(effort) && effort !== "persistent" ? [effort] : []);
        return [{ id: slug, name: display_name || slug, efforts }];
      });
    },
    async list() {
      if (!run) return [];
      return (await readStored()).map(({ model: _model, ...conversation }): Conversation => ({ ...conversation, tool: "codex", open: false }));
    },
    // Codex keeps a conversation to one writer and says so when it is called.
    isOpen: async () => false,
    async ask({ id, model, ...choices }, prompt, signal) {
      const lastModel = model ?? (await readStored()).find((conversation) => conversation.id === id)?.model;
      return (await answerFrom(["resume", "--json", id], { ...choices, model: lastModel }, prompt, signal)).answer;
    },
    async start({ name: _name, ...choices }, prompt, signal) {
      const { id, answer } = await answerFrom(["--json"], choices, prompt, signal);
      if (!id || !conversationId.test(id)) throw new Error("Codex did not say which conversation it created");
      return { id, answer };
    },
  };
};
