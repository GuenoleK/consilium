import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, isAbsolute, join, resolve, sep } from "node:path";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import {
  agentIdSchema,
  conversationSchema,
  CONSILIUM_VERSION,
  MAX_ATTACHMENT_BYTES,
  MAX_MESSAGE_BODY_LENGTH,
  MAX_TOPIC_DESCRIPTION_LENGTH,
  MAX_TOPIC_TITLE_LENGTH,
  type AgentTool,
} from "@consilium/core";
import { createAntigravityConversations } from "./conversations/antigravityConversations.js";
import { createCodexConversations } from "./conversations/codexConversations.js";
import { createClaudeConversations } from "./conversations/claudeConversations.js";
import { ConversationCaller } from "./conversations/conversationCaller.js";
import type { ConversationTools } from "./conversations/conversationTool.js";
import { pickFolder } from "./folderPicker.js";
import { REMOTE_REQUEST_HEADER } from "./remoteRequest.js";
import { ConsiliumStore } from "./store.js";

const safeInlineMediaTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "application/pdf",
]);

const isSafeInlineMediaType = (mediaType: string) => {
  const normalized = mediaType.split(";")[0]?.trim().toLowerCase() || "";
  return safeInlineMediaTypes.has(normalized)
    || normalized.startsWith("audio/")
    || normalized.startsWith("video/");
};

const isPage = (mediaType: string, name: string) => /^text\/html\b/i.test(mediaType) || /\.html?$/i.test(name);

/** A page made by an agent runs on its own: no access to Consilium, to its data or to the network. */
const PAGE_POLICY = "sandbox allow-scripts allow-forms; default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

/** A long page scrolls with a thin bar. Added last, and without weight: the page keeps its own choice. */
const PAGE_SCROLLBAR = Buffer.from("\n<style>:where(html) { scrollbar-width: thin; scrollbar-color: rgb(128 128 128 / .55) transparent; }</style>\n");

const staticMimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

export interface CreateAppOptions {
  staticDir?: string;
  conversationTools?: ConversationTools;
  pickFolder?: typeof pickFolder;
}

export const createApp = (store = new ConsiliumStore(), options: CreateAppOptions = {}) => {
  const app = new Hono();
  const conversationTools = options.conversationTools ?? {
    claude: createClaudeConversations(),
    codex: createCodexConversations(),
    antigravity: createAntigravityConversations(),
  };
  const caller = new ConversationCaller(store, conversationTools);
  const isRemote = (context: Context) => context.req.header(REMOTE_REQUEST_HEADER) !== undefined;
  const apiPort = Number(process.env.CONSILIUM_PORT || 4337);
  const webPort = Number(process.env.CONSILIUM_WEB_PORT || 5173);
  const allowedOrigins = Array.from(new Set([
    `http://127.0.0.1:${webPort}`,
    `http://localhost:${webPort}`,
    `http://127.0.0.1:${apiPort}`,
    `http://localhost:${apiPort}`,
    "http://127.0.0.1:5173",
    "http://localhost:5173",
  ]));

  app.onError((error, context) => {
    if (error instanceof z.ZodError) {
      return context.json({ error: "Validation failed", issues: error.issues }, 400);
    }
    if (error instanceof SyntaxError) {
      return context.json({ error: "Invalid JSON body" }, 400);
    }
    if (error instanceof Error) {
      if (/not found$/i.test(error.message)) {
        return context.json({ error: error.message }, 404);
      }
      if (/(not participating|already|cannot be|does not cover)/i.test(error.message)) {
        return context.json({ error: error.message }, 409);
      }
    }
    console.error(error);
    return context.json({ error: "Internal server error" }, 500);
  });

  app.use("/api/*", cors({ origin: allowedOrigins }));
  app.get("/api/health", (context) => context.json({ ok: true, pid: process.pid, version: CONSILIUM_VERSION }));

  app.get("/api/events", (context) => {
    context.header("Cache-Control", "no-cache");
    context.header("X-Accel-Buffering", "no");
    return streamSSE(context, async (stream) => {
      await stream.writeSSE({ event: "ready", data: JSON.stringify({ at: new Date().toISOString() }) });

      let closed = false;
      let writeTail = Promise.resolve();
      const enqueue = (fn: () => Promise<void>) => {
        if (closed) return;
        writeTail = writeTail.then(fn, fn).catch(() => undefined);
      };

      const unsubscribe = store.subscribe((event) => {
        enqueue(() => stream.writeSSE({ event: "update", data: JSON.stringify(event) }));
      });
      const stopWatching = caller.watchOpen();
      const keepalive = setInterval(() => {
        enqueue(() => stream.writeSSE({ event: "ping", data: "" }));
      }, 25_000);

      await new Promise<void>((resolveAbort) => {
        stream.onAbort(() => {
          closed = true;
          clearInterval(keepalive);
          stopWatching();
          unsubscribe();
          resolveAbort();
        });
      });
    });
  });

  app.get("/api/topics", async (context) => context.json(await store.listTopics()));
  app.post("/api/topics", async (context) => {
    const input = z.object({
      title: z.string().trim().min(1).max(MAX_TOPIC_TITLE_LENGTH),
      description: z.string().trim().max(MAX_TOPIC_DESCRIPTION_LENGTH).default(""),
    }).parse(await context.req.json());
    return context.json(await store.createTopic(input), 201);
  });
  app.patch("/api/topics/:id", async (context) => {
    const input = z.object({
      title: z.string().trim().min(1).max(MAX_TOPIC_TITLE_LENGTH).optional(),
      description: z.string().trim().max(MAX_TOPIC_DESCRIPTION_LENGTH).optional(),
    }).parse(await context.req.json());
    const topic = await store.updateTopic(context.req.param("id"), input);
    return topic ? context.json(topic) : context.json({ error: "Topic not found" }, 404);
  });
  for (const [action, archived] of [["archive", true], ["unarchive", false]] as const) {
    app.post(`/api/topics/:id/${action}`, async (context) => {
      const topic = await store.setTopicArchived(context.req.param("id"), archived);
      return topic ? context.json(topic) : context.json({ error: "Topic not found" }, 404);
    });
  }
  app.post("/api/topics/:id/reset", async (context) => {
    const topic = await store.resetTopic(context.req.param("id"));
    return topic ? context.json(topic) : context.json({ error: "Topic not found" }, 404);
  });
  app.delete("/api/topics/:id", async (context) => {
    const agentIds = z.array(agentIdSchema).parse(context.req.queries("agentId") ?? []);
    const deleted = await store.deleteTopic(context.req.param("id"), agentIds);
    return deleted ? context.body(null, 204) : context.json({ error: "Topic not found" }, 404);
  });
  app.get("/api/topics/:id", async (context) => {
    const topic = await store.getTopic(context.req.param("id"));
    return topic ? context.json(topic) : context.json({ error: "Topic not found" }, 404);
  });
  app.post("/api/topics/:id/participants", async (context) => {
    const input = z.object({ agentId: agentIdSchema }).parse(await context.req.json());
    try {
      return context.json(await store.addParticipant(context.req.param("id"), input.agentId));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return context.json({ error: message }, message === "Topic not found" ? 404 : 409);
    }
  });
  app.delete("/api/topics/:id/participants/:agentId", async (context) => {
    const parsedId = agentIdSchema.safeParse(context.req.param("agentId"));
    if (!parsedId.success) return context.json({ error: "Invalid agent id" }, 400);
    return context.json(await store.removeParticipant(context.req.param("id"), parsedId.data));
  });

  // Calling a conversation starts a program on this computer: never from a remote access, nor from the page of another site.
  const isForeign = (context: Context) => isRemote(context) || !allowedOrigins.includes(context.req.header("origin") ?? allowedOrigins[0]);
  app.use("/api/conversations/*", async (context, next) => isForeign(context) ? context.json({ error: "Only available on the computer where Consilium runs" }, 403) : next());
  app.get("/api/conversations", async (context) => {
    const lists = await Promise.allSettled(Object.values(conversationTools).map((tool) => tool.list()));
    const failures = lists.filter((list) => list.status === "rejected");
    for (const { reason } of failures) console.error(reason);
    if (failures.length === lists.length) throw failures[0].reason;
    return context.json(lists.flatMap((list) => list.status === "fulfilled" ? list.value : []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  });
  app.post("/api/conversations", async (context) => {
    const input = z.object({
      topicId: z.string().min(1), tool: conversationSchema.shape.tool, conversationId: conversationSchema.shape.id,
      agentId: agentIdSchema, name: z.string().trim().min(1).max(80),
    }).parse(await context.req.json());
    const found = (await conversationTools[input.tool].list()).find((conversation) => conversation.id === input.conversationId && !conversation.inviteOnly);
    if (!found) return context.json({ error: "Conversation not found" }, 404);
    const { tool, id, title, cwd, open } = found;
    return context.json(await store.seatConversation(input.topicId, input.agentId, input.name, { tool, id, title, cwd, ...(open ? { open } : {}) }), 201);
  });

  const listAgentTools = async () => (await Promise.all(Object.entries(conversationTools).map(async ([tool, { models }]): Promise<AgentTool[]> => {
    const found = await models();
    if (!found) return [];
    const levels = found.flatMap(({ efforts }) => efforts.length ? [efforts] : []);
    return [{ tool: tool as AgentTool["tool"], models: found, efforts: (levels[0] ?? []).filter((effort) => levels.every((other) => other.includes(effort))) }];
  }))).flat();
  app.get("/api/conversations/tools", async (context) => context.json(await listAgentTools()));
  app.patch("/api/conversations/agents/:agentId", async (context) => {
    const agentId = agentIdSchema.parse(context.req.param("agentId"));
    const { effort } = z.object({ effort: z.string().nullable() }).parse(await context.req.json());
    const conversation = (await store.getAgent(agentId))?.conversation;
    const found = conversation && (await listAgentTools()).find(({ tool }) => tool === conversation.tool);
    // The model of a saved conversation is the choice of its tool.
    const efforts = (found?.models.find(({ id }) => id === conversation?.model) ?? found)?.efforts;
    if (effort && !efforts?.includes(effort)) return context.json({ error: "Reasoning level not found" }, 404);
    return context.json(await store.setConversationEffort(agentId, effort ?? undefined));
  });
  app.post("/api/conversations/folder", async (context) => context.json({ path: await (options.pickFolder ?? pickFolder)(context.req.raw.signal) }));
  // The conversation itself is created by its tool, with the first message of the user.
  app.post("/api/conversations/new", async (context) => {
    const { topicId, agentId, name, tool, cwd, model, effort } = z.object({
      topicId: z.string().min(1), tool: conversationSchema.shape.tool, cwd: z.string().trim().min(1).max(1_000),
      agentId: agentIdSchema, name: z.string().trim().min(1).max(80), model: z.string().optional(), effort: z.string().optional(),
    }).parse(await context.req.json());
    const found = (await listAgentTools()).find((candidate) => candidate.tool === tool);
    if (!found) return context.json({ error: "Tool not found" }, 404);
    const chosen = model ? found.models.find(({ id }) => id === model) : found;
    if (!chosen) return context.json({ error: "Model not found" }, 404);
    if (effort && !chosen.efforts.includes(effort)) return context.json({ error: "Reasoning level not found" }, 404);
    const isFolder = isAbsolute(cwd) && await stat(cwd).then((info) => info.isDirectory(), () => false);
    if (!isFolder) return context.json({ error: "This folder does not exist" }, 422);
    return context.json(await store.seatConversation(topicId, agentId, name, { tool, id: randomUUID(), title: name, cwd: resolve(cwd), model, effort, fresh: true }), 201);
  });

  app.get("/api/search", async (context) => {
    const query = z.object({
      q: z.string().trim().min(1).max(200),
      topicId: z.string().trim().min(1).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }).safeParse({
      q: context.req.query("q"),
      topicId: context.req.query("topicId"),
      limit: context.req.query("limit"),
    });
    if (!query.success) return context.json({ error: "Invalid search query" }, 400);
    return context.json(await store.searchMessages(query.data.q, { topicId: query.data.topicId, limit: query.data.limit }));
  });

  app.get("/api/topics/:id/messages", async (context) => {
    const before = context.req.query("before");
    const limit = context.req.query("limit");
    if (before !== undefined || limit !== undefined) {
      const query = z.object({
        before: z.string().datetime().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(60),
      }).safeParse({ before, limit });
      if (!query.success) return context.json({ error: "Invalid message page query" }, 400);
      return context.json(await store.listMessagePage(context.req.param("id"), query.data.before, query.data.limit));
    }
    return context.json(await store.listMessages(context.req.param("id"), context.req.query("since")));
  });
  app.post("/api/topics/:id/messages", async (context) => {
    const input = z.object({
      authorId: z.string().min(1),
      authorName: z.string().min(1),
      authorKind: z.enum(["human", "agent", "system"]),
      body: z.string().min(1).max(MAX_MESSAGE_BODY_LENGTH),
      attachmentIds: z.array(z.string()).default([]),
      sessionId: z.string().trim().min(1).max(120).optional(),
      replyToId: z.string().optional(),
    }).parse(await context.req.json());
    const { attachmentIds, replyToId, sessionId, ...messageInput } = input;
    if (messageInput.authorKind === "agent") {
      const agent = await store.getAgent(messageInput.authorId);
      if (!agent || agent.status === "offline" || !sessionId || agent.sessionId !== sessionId) {
        return context.json({ error: "Agent session is not the current owner; restart this Consilium MCP process and register the agent again" }, 409);
      }
    }
    const topicId = context.req.param("id");
    const replyToMessage = replyToId ? await store.getMessage(topicId, replyToId) : undefined;
    if (replyToId && !replyToMessage) return context.json({ error: "Reply target not found in this topic" }, 404);
    const replyTo = replyToMessage && {
      id: replyToMessage.id,
      authorId: replyToMessage.authorId,
      authorName: replyToMessage.authorName,
      authorKind: replyToMessage.authorKind,
      body: replyToMessage.body,
    };
    const message = await store.addMessage({ ...messageInput, attachments: [], replyTo, topicId });
    const posted = attachmentIds.length ? await store.attachToMessage(message.id, attachmentIds) : message;
    void caller.deliver(message, { remote: isRemote(context) }).catch(console.error);
    return context.json(posted, 201);
  });
  app.post("/api/topics/:id/attachments", async (context) => {
    const body = await context.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) return context.json({ error: "A file is required" }, 400);
    if (file.size > MAX_ATTACHMENT_BYTES) return context.json({ error: "File exceeds 25 MB" }, 413);
    return context.json(await store.saveAttachment(context.req.param("id"), file), 201);
  });
  app.get("/api/attachments/:id", async (context) => {
    const found = await store.getAttachment(context.req.param("id"));
    if (!found) return context.json({ error: "Attachment not found" }, 404);
    const wantInline = context.req.query("download") !== "1" && isSafeInlineMediaType(found.attachment.mediaType);
    const disposition = wantInline ? "inline" : "attachment";
    return new Response(found.data, {
      headers: {
        "content-type": found.attachment.mediaType,
        "content-length": String(found.attachment.size),
        "content-disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(found.attachment.name)}`,
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'",
      },
    });
  });
  app.get("/api/attachments/:id/page", async (context) => {
    const found = await store.getAttachment(context.req.param("id"));
    if (!found || !isPage(found.attachment.mediaType, found.attachment.name)) return context.json({ error: "Page not found" }, 404);
    return new Response(Buffer.concat([found.data, PAGE_SCROLLBAR]), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "content-security-policy": PAGE_POLICY,
      },
    });
  });
  app.delete("/api/attachments/:id", async (context) => {
    const deleted = await store.deleteAttachment(context.req.param("id"));
    return deleted ? context.body(null, 204) : context.json({ error: "Attachment not found" }, 404);
  });
  app.get("/api/topics/:id/authorizations", async (context) => context.json(await store.listAuthorizations(context.req.param("id"))));
  app.post("/api/topics/:id/authorizations", async (context) => {
    const input = z.object({
      kind: z.string().trim().min(1).max(80), action: z.string().trim().min(1).max(160), details: z.string().trim().min(1).max(2_000),
      requestedBy: z.string().min(1), requestedByName: z.string().trim().min(1).max(80),
    }).parse(await context.req.json());
    return context.json(await store.createAuthorization({ ...input, topicId: context.req.param("id") }), 201);
  });
  app.get("/api/authorizations/:id", async (context) => {
    const authorization = await store.getAuthorization(context.req.param("id"));
    return authorization ? context.json(authorization) : context.json({ error: "Authorization not found" }, 404);
  });
  app.post("/api/authorizations/:id/resolve", async (context) => {
    const input = z.object({ decision: z.enum(["approved", "rejected"]), resolvedBy: z.string().min(1), decisionNote: z.string().max(2_000).optional() }).parse(await context.req.json());
    const authorization = await store.resolveAuthorization(context.req.param("id"), input);
    return authorization ? context.json(authorization) : context.json({ error: "Authorization not found" }, 404);
  });
  app.post("/api/authorizations/:id/consume", async (context) => {
    const input = z.object({ topicId: z.string().min(1), requestedBy: z.string().min(1), kind: z.string().min(1) }).parse(await context.req.json());
    const authorization = await store.consumeAuthorization(context.req.param("id"), input);
    return authorization ? context.json(authorization) : context.json({ error: "Authorization not found" }, 404);
  });
  app.get("/api/agents", async (context) => context.json(await store.listAgents()));
  app.post("/api/agents", async (context) => {
    const input = z.object({
      id: agentIdSchema,
      name: z.string().trim().min(1).max(80),
      model: z.string().trim().min(1).optional(),
      sessionId: z.string().trim().min(1).max(120).optional(),
      claimSession: z.boolean().default(false),
      takeover: z.boolean().default(false),
      status: z.enum(["online", "listening", "working", "away", "offline"]).default("online"),
      activeTopicId: z.string().optional(),
      activeTopicTitle: z.string().trim().min(1).max(200).optional(),
    }).parse(await context.req.json());
    return context.json(await store.registerAgent(input));
  });
  app.post("/api/agents/:id/disconnect", async (context) => {
    let body: unknown = {};
    try { body = await context.req.json(); } catch { /* Browser disconnects may have no body. */ }
    const input = z.object({ sessionId: z.string().trim().min(1).max(120).optional() }).parse(body);
    const agent = await store.disconnectAgent(context.req.param("id"), input.sessionId);
    return agent ? context.json(agent) : context.json({ error: "Agent not found" }, 404);
  });
  app.post("/api/agents/:id/read", async (context) => {
    const input = z.object({
      topicId: z.string().min(1), readUpTo: z.string().datetime(), sessionId: z.string().trim().min(1).max(120).optional(),
    }).parse(await context.req.json());
    const agent = await store.markRead(context.req.param("id"), input.topicId, input.readUpTo, input.sessionId);
    return agent ? context.json(agent) : context.json({ error: "Agent or topic not found" }, 404);
  });
  app.delete("/api/agents/:id", async (context) => {
    const parsedId = agentIdSchema.safeParse(context.req.param("id"));
    if (!parsedId.success) return context.json({ error: "Invalid agent id" }, 400);
    const agent = await store.deleteAgent(parsedId.data);
    return agent ? context.body(null, 204) : context.json({ error: "Agent not found" }, 404);
  });
  app.get("/api/tasks", async (context) => context.json(await store.listTasks({
    topicId: context.req.query("topicId"),
    assignedAgentId: context.req.query("assignedAgentId"),
    activeOnly: context.req.query("activeOnly") === "true",
  })));
  app.post("/api/tasks", async (context) => {
    const input = z.object({
      topicId: z.string().min(1), title: z.string().min(1), description: z.string().default(""),
      requestedBy: z.string().min(1), assignedAgentId: z.string().optional(), clientRequestId: z.string().optional(),
    }).parse(await context.req.json());
    return context.json(await store.createTask(input), 201);
  });
  app.get("/api/tasks/:id", async (context) => {
    const task = await store.getTask(context.req.param("id"));
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.post("/api/tasks/:id/claim", async (context) => {
    const input = z.object({ agentId: z.string().min(1), workerId: z.string().optional() }).parse(await context.req.json());
    const task = await store.claimTask(context.req.param("id"), input.agentId, input.workerId);
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.patch("/api/tasks/:id", async (context) => {
    const input = z.object({
      status: z.enum(["pending", "claimed", "running", "awaiting_approval", "waiting_for_input", "completed", "failed", "cancelled"]).optional(),
      progress: z.number().int().min(0).max(100).optional(), result: z.string().optional(),
      error: z.string().optional(), workerId: z.string().optional(),
    }).parse(await context.req.json());
    const task = await store.updateTask(context.req.param("id"), input);
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.post("/api/tasks/:id/instructions", async (context) => {
    const input = z.object({ authorId: z.string().min(1), authorName: z.string().min(1), body: z.string().min(1) }).parse(await context.req.json());
    const task = await store.addTaskInstruction(context.req.param("id"), input);
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.post("/api/tasks/:id/approvals", async (context) => {
    const input = z.object({
      requestedBy: z.string().min(1), action: z.string().min(1), details: z.string().min(1),
      riskLevel: z.enum(["free", "confirmation", "restricted"]),
    }).parse(await context.req.json());
    const approval = await store.requestApproval(context.req.param("id"), input);
    return approval ? context.json(approval, 201) : context.json({ error: "Task not found" }, 404);
  });
  app.post("/api/tasks/:taskId/approvals/:approvalId/resolve", async (context) => {
    const input = z.object({
      decision: z.enum(["approved", "rejected"]), resolvedBy: z.string().min(1), decisionNote: z.string().optional(),
    }).parse(await context.req.json());
    const result = await store.resolveApproval(context.req.param("taskId"), context.req.param("approvalId"), input);
    return result ? context.json(result) : context.json({ error: "Task or approval not found" }, 404);
  });
  app.post("/api/tasks/:id/cancel", async (context) => {
    const input = z.object({ requestedBy: z.string().min(1) }).parse(await context.req.json());
    const task = await store.cancelTask(context.req.param("id"), input.requestedBy);
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.post("/api/tasks/:id/archive", async (context) => {
    const task = await store.archiveTask(context.req.param("id"));
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.post("/api/tasks/:id/unarchive", async (context) => {
    const task = await store.unarchiveTask(context.req.param("id"));
    return task ? context.json(task) : context.json({ error: "Task not found" }, 404);
  });
  app.delete("/api/tasks/:id", async (context) => {
    const deleted = await store.deleteTask(context.req.param("id"));
    return deleted ? context.body(null, 204) : context.json({ error: "Task not found" }, 404);
  });

  if (options.staticDir && existsSync(options.staticDir)) {
    const rootDir = resolve(options.staticDir);
    const indexPath = join(rootDir, "index.html");

    const serveStatic = async (filePath: string, headOnly: boolean, cacheControl: string) => {
      const content = headOnly ? undefined : await readFile(filePath);
      const mimeType = staticMimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream";
      return new Response(content ?? null, {
        headers: {
          "content-type": mimeType,
          "cache-control": cacheControl,
          "x-content-type-options": "nosniff",
        },
      });
    };

    app.get("*", async (context) => {
      if (context.req.path.startsWith("/api/")) return context.json({ error: "Not found" }, 404);
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(context.req.path);
      } catch {
        return context.text("Bad Request", 400);
      }
      const relativePath = decodedPath.replace(/^\/+/, "") || "index.html";
      const candidatePath = resolve(rootDir, relativePath);
      if (candidatePath !== rootDir && !candidatePath.startsWith(`${rootDir}${sep}`)) {
        return context.text("Forbidden", 403);
      }
      const headOnly = context.req.method === "HEAD";
      try {
        const info = await stat(candidatePath);
        if (info.isFile()) {
          const isImmutable = relativePath.startsWith("assets/");
          return serveStatic(candidatePath, headOnly, isImmutable ? "public, max-age=31536000, immutable" : "no-cache");
        }
      } catch {
        // Fall through to SPA fallback below.
      }
      if (!extname(relativePath) && existsSync(indexPath)) {
        return serveStatic(indexPath, headOnly, "no-cache");
      }
      return context.text("Not Found", 404);
    });
  }

  return app;
};
