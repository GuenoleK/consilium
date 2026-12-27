import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { Conversation } from "@consilium/core";
import { findCommand, runCommand, type Run } from "./command.js";
import { conversationAnswerTimeoutMs, conversationListLimit, firstLine, modelName, type ConversationChoices, type ConversationTool } from "./conversationTool.js";

const sessionFile = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/i;
/** Conversations run to hundreds of megabytes: only their two ends are read. */
const endBytes = 64 * 1024;
const efforts = ["low", "medium", "high", "xhigh", "max"];
/** Claude Code takes these names for the latest model of each family. */
const models = ["fable", "opus", "sonnet", "haiku"].map((id) => ({ id, name: `${id[0].toUpperCase()}${id.slice(1)}`, efforts }));

interface Entry {
  type?: string; cwd?: string; entrypoint?: string; customTitle?: string; aiTitle?: string;
  isMeta?: boolean; message?: { model?: string; content?: unknown };
}
type StoredConversation = Omit<Conversation, "open"> & { model?: string };

const parseEntries = (text: string) => text.split("\n").flatMap((line): Entry[] => {
  try { return [JSON.parse(line) as Entry]; } catch { return []; }
});

const firstRequest = (entries: Entry[]) => {
  for (const { type, isMeta, message } of entries) {
    if (type !== "user" || isMeta) continue;
    const content = message?.content;
    const text = typeof content === "string" ? content
      : Array.isArray(content) ? content.find((part) => part?.type === "text")?.text : undefined;
    const line = typeof text === "string" && !text.trimStart().startsWith("<") ? firstLine(text) : "";
    if (line) return line;
  }
  return undefined;
};

/** Undefined for automated runs, and when the folder the conversation needs is gone. */
const readConversation = async (path: string, id: string, size: number, updatedAt: string): Promise<StoredConversation | undefined> => {
  const file = await open(path, "r");
  try {
    const read = async (position: number) => {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(Math.min(endBytes, size)), 0, Math.min(endBytes, size), position);
      return parseEntries(buffer.toString("utf8", 0, bytesRead));
    };
    const start = await read(0);
    const end = size > endBytes ? await read(size - endBytes) : start;
    // Only its origin counts: a call from Consilium also leaves automated entries.
    if (start.find((entry) => entry.entrypoint)?.entrypoint?.startsWith("sdk-")) return undefined;
    const cwd = [...start, ...end].find((entry) => entry.cwd)?.cwd;
    if (!cwd || !existsSync(cwd)) return undefined;
    const latest = (key: "customTitle" | "aiTitle") => end.findLast((entry) => entry[key])?.[key] ?? start.findLast((entry) => entry[key])?.[key];
    const model = end.findLast((entry) => entry.type === "assistant" && entry.message?.model?.startsWith("claude-"))?.message?.model;
    return { tool: "claude", id, cwd, updatedAt, model, title: latest("customTitle") || latest("aiTitle") || firstRequest(start) || basename(cwd) };
  } finally {
    await file.close();
  }
};

const runClaude = (): Run | undefined => {
  const command = findCommand("claude");
  return command ? (args, options) => runCommand(command, args, options) : undefined;
};

export const createClaudeConversations = (configDirectory = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), run = runClaude()): ConversationTool => {
  const known = new Map<string, { version: string; conversation?: StoredConversation }>();

  const listStored = async () => {
    const root = join(configDirectory, "projects");
    const folders = await readdir(root).catch(() => [] as string[]);
    const files = (await Promise.all(folders.map(async (folder) => {
      const names = await readdir(join(root, folder)).catch(() => [] as string[]);
      return Promise.all(names.flatMap((name) => {
        const id = sessionFile.exec(name)?.[1];
        const path = join(root, folder, name);
        return id ? [stat(path).then((info) => ({ id, path, size: info.size, time: info.mtimeMs }), () => undefined)] : [];
      }));
    }))).flat().filter((file) => file !== undefined).sort((a, b) => b.time - a.time).slice(0, conversationListLimit);

    const conversations: StoredConversation[] = [];
    for (const { id, path, size, time } of files) {
      const version = `${size}:${time}`;
      let entry = known.get(path);
      if (entry?.version !== version) {
        entry = { version, conversation: await readConversation(path, id, size, new Date(time).toISOString()).catch(() => undefined) };
        known.set(path, entry);
      }
      if (entry.conversation) conversations.push(entry.conversation);
    }
    return conversations;
  };

  const listOpenIds = async () => {
    if (!run) throw new Error("Claude Code was not found on this computer");
    const sessions = JSON.parse(await run(["agents", "--json"], { timeoutMs: 20_000 })) as Array<{ sessionId?: string }>;
    return new Set(sessions.flatMap(({ sessionId }) => sessionId ? [sessionId] : []));
  };

  const answerFrom = async (conversation: string[], { cwd, model, effort }: ConversationChoices, prompt: string, signal: AbortSignal) => {
    if (!run) throw new Error("Claude Code was not found on this computer");
    if (!existsSync(cwd)) throw new Error("The folder of this conversation no longer exists");
    // Nobody is there to approve anything: only reading, inside the folder of the conversation.
    const output = await run([
      "-p", ...conversation, "--output-format", "json",
      "--restricted", "--strict-mcp-config", "--permission-prompts", "none", "--tools", "Read,Grep,Glob",
      ...(model && modelName.test(model) ? ["--model", model] : []),
      ...(effort && modelName.test(effort) ? ["--effort", effort] : []),
    ], { cwd, input: prompt, signal, timeoutMs: conversationAnswerTimeoutMs });
    const answer = JSON.parse(output) as { is_error?: boolean; result?: string };
    if (answer.is_error || !answer.result?.trim()) throw new Error(answer.result?.trim() || "Claude Code gave no answer");
    return answer.result.trim();
  };

  return {
    models: async () => run && models,
    async list() {
      if (!run) return [];
      const [stored, openIds] = await Promise.all([listStored(), listOpenIds()]);
      return stored.map(({ model: _model, ...conversation }) => ({ ...conversation, open: openIds.has(conversation.id) }));
    },
    async isOpen(id) {
      return (await listOpenIds()).has(id);
    },
    async ask({ id, model, ...choices }, prompt, signal) {
      const lastModel = model ?? (await listStored()).find((conversation) => conversation.id === id)?.model;
      return answerFrom(["--resume", id], { ...choices, model: lastModel }, prompt, signal);
    },
    async start({ name, ...choices }, prompt, signal) {
      const id = randomUUID();
      return { id, answer: await answerFrom(["--session-id", id, "--name", name], choices, prompt, signal) };
    },
  };
};
