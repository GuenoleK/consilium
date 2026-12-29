import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import {
  agentPresenceStaleAfterMs,
  type Agent,
  type ApprovalRequest,
  type Attachment,
  type AuthorizationRequest,
  type ConsiliumEvent,
  type ConsiliumEventType,
  type ConsiliumSnapshot,
  type ConsiliumTask,
  type Message,
  type MessageSearchResult,
  type RiskLevel,
  type TaskStatus,
  type Topic,
} from "@consilium/core";

const now = () => new Date().toISOString();
const activeAgentStatuses = new Set<Agent["status"]>(["online", "listening", "working"]);
const reservedAgentIds = new Set(["human", "system", "vous", "tous", "all"]);
// An agent doing real local work (reading files, running tests) between Consilium tool calls can
// easily go 20-40s without touching this server at all; a short TTL here reads that normal work
// gap as "inactive" even though the agent is actively engaged with the task. Generous enough to
// tolerate realistic work stretches, still short enough to catch a genuine disconnect promptly.
// A saved conversation has no process to report its presence: it can be called until it is disconnected.
const hasFreshPresence = (agent: Agent) => activeAgentStatuses.has(agent.status)
  && (Boolean(agent.conversation) || Date.now() - new Date(agent.lastSeenAt).getTime() <= agentPresenceStaleAfterMs);

const normalizeTopicMentionKey = (title: string) => title
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "-")
  .replace(/^-+|-+$/g, "")
  .slice(0, 48)
  .replace(/-+$/g, "");

const uniqueTopicMentionKey = (title: string, usedKeys: Set<string>, fallbackId?: string) => {
  const base = normalizeTopicMentionKey(title) || `conversation-${fallbackId?.slice(0, 8) || "topic"}`;
  let key = base;
  let suffix = 2;
  while (usedKeys.has(key)) {
    const suffixText = `-${suffix++}`;
    key = `${base.slice(0, Math.max(1, 48 - suffixText.length))}${suffixText}`;
  }
  usedKeys.add(key);
  return key;
};

const agentMentionPattern = /(?<![\p{L}\p{N}._-])@([\p{L}\p{N}_-]+)/gu;
const topicMentionPattern = /(?<![\p{L}\p{N}._-])#([\p{L}\p{N}_-]+)/gu;
// Code is quoted material, not addressing: `@OptIn(...)` or a fenced snippet must never be read as a
// mention (the web renderer already ignores code for the same reason).
const codePattern = /```[\s\S]*?(?:```|$)|`[^`\r\n]*`/g;
export const stripCode = (body: string) => body.replace(codePattern, " ");

const initialSnapshot = (): ConsiliumSnapshot => {
  const createdAt = now();
  const topicId = randomUUID();
  return {
    topics: [{
      id: topicId,
      mentionKey: "welcome-to-the-round-table",
      title: "Welcome to the round table",
      description: "A shared space to frame the project and coordinate agents.",
      createdAt,
      updatedAt: createdAt,
      messageCount: 1,
      participantIds: ["human"],
    }],
    messages: [{
      id: randomUUID(),
      topicId,
      authorId: "system",
      authorName: "Consilium",
      authorKind: "system",
      body: "The table is open. Connect an agent and mention it to begin.",
      mentions: [],
      topicMentions: [],
      attachments: [],
      createdAt,
    }],
    agents: [],
    attachments: [],
    tasks: [],
    authorizations: [],
  };
};

export class ConsiliumStore {
  private snapshot: ConsiliumSnapshot = initialSnapshot();
  private messagesByTopic = new Map<string, Message[]>();
  /** Sessions of the agents that were deleted, so that their heartbeats do not bring them back. */
  private readonly deletedSessions = new Set<string>();
  private loaded = false;
  private loadPromise?: Promise<void>;
  private persistTail: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<(event: ConsiliumEvent) => void>();
  private readonly filePath: string;
  private readonly mediaDirectory: string;

  constructor(filePath = join(process.env.CONSILIUM_DATA_DIR || join(homedir(), ".consilium"), "consilium.json")) {
    this.filePath = filePath;
    this.mediaDirectory = join(dirname(filePath), "media");
    this.rebuildMessageIndex();
  }

  subscribe(listener: (event: ConsiliumEvent) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(type: ConsiliumEventType, topicId?: string) {
    const event: ConsiliumEvent = { type, ...(topicId ? { topicId } : {}), at: now() };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber failures from store mutations.
      }
    }
  }

  private rebuildMessageIndex() {
    const next = new Map<string, Message[]>();
    for (const message of this.snapshot.messages) {
      let list = next.get(message.topicId);
      if (!list) {
        list = [];
        next.set(message.topicId, list);
      }
      list.push(message);
    }
    for (const list of next.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    this.messagesByTopic = next;
  }

  private async ensureLoaded() {
    if (this.loaded) return;
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = (async () => {
      try {
        const raw = await readFile(this.filePath, "utf8");
        this.snapshot = JSON.parse(raw) as ConsiliumSnapshot;
        this.snapshot.attachments ??= [];
        this.snapshot.tasks ??= [];
        this.snapshot.authorizations ??= [];
        let snapshotChanged = false;
        const usedTopicMentionKeys = new Set<string>();
        this.snapshot.topics = this.snapshot.topics.map((topic) => {
          const existingKey = typeof topic.mentionKey === "string" ? topic.mentionKey.trim().toLowerCase() : "";
          const mentionKey = existingKey && !usedTopicMentionKeys.has(existingKey)
            ? (usedTopicMentionKeys.add(existingKey), existingKey)
            : uniqueTopicMentionKey(topic.title, usedTopicMentionKeys, topic.id);
          if (mentionKey !== existingKey) snapshotChanged = true;
          return mentionKey === topic.mentionKey ? topic : { ...topic, mentionKey };
        });
        this.snapshot.messages = this.snapshot.messages.map((message) => {
          const topicMentions = message.topicMentions ?? [];
          if (message.attachments === undefined || message.topicMentions === undefined) snapshotChanged = true;
          return { ...message, attachments: message.attachments ?? [], topicMentions };
        });
        const agentCountBeforeMigration = this.snapshot.agents.length;
        this.snapshot.agents = this.snapshot.agents.filter((agent) => !(
          agent.status === "away"
          && ((agent.id === "codex" && agent.name === "Codex" && agent.model === "OpenAI")
            || (agent.id === "claude" && agent.name === "Claude" && agent.model === "Anthropic"))
        ));
        if (this.snapshot.agents.length !== agentCountBeforeMigration) snapshotChanged = true;
        // The site stopped while it was waiting for the answer of a conversation.
        for (const agent of this.snapshot.agents) {
          if (agent.conversation && agent.status === "working") {
            Object.assign(agent, { status: "listening", activeTopicId: undefined, activeTopicTitle: undefined });
            snapshotChanged = true;
          }
        }
        this.rebuildMessageIndex();
        if (snapshotChanged) await this.persist();
        this.loaded = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
          this.snapshot = initialSnapshot();
          this.rebuildMessageIndex();
          await this.persist();
          this.loaded = true;
          return;
        }
        this.loadPromise = undefined;
        throw error;
      }
    })();

    return this.loadPromise;
  }

  private persist() {
    const snapshotText = JSON.stringify(this.snapshot, null, 2);
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    const writeSnapshot = async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      try {
        await writeFile(temporaryPath, snapshotText, "utf8");
        await rename(temporaryPath, this.filePath);
      } finally {
        await unlink(temporaryPath).catch(() => undefined);
      }
    };
    const next = this.persistTail.then(writeSnapshot, writeSnapshot);
    this.persistTail = next.catch(() => undefined);
    return next;
  }

  async listTopics() {
    await this.ensureLoaded();
    return [...this.snapshot.topics].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getTopic(id: string) {
    await this.ensureLoaded();
    return this.snapshot.topics.find((topic) => topic.id === id);
  }

  async addParticipant(topicId: string, agentId: string) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === topicId);
    if (!topic) throw new Error("Topic not found");
    const normalizedAgentId = agentId.trim().toLowerCase();
    if (!this.snapshot.agents.some((agent) => agent.id === normalizedAgentId)) throw new Error("Agent not found");
    if (topic.participantIds.some((participantId) => participantId.toLowerCase() === normalizedAgentId)) return topic;
    topic.participantIds = [...topic.participantIds, normalizedAgentId];
    topic.updatedAt = now();
    await this.persist();
    this.emit("topics", topic.id);
    return topic;
  }

  async removeParticipant(topicId: string, agentId: string) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === topicId);
    if (!topic) throw new Error("Topic not found");
    const normalizedAgentId = agentId.trim().toLowerCase();
    if (normalizedAgentId === "human") throw new Error("Human participant cannot be removed");
    const nextParticipants = topic.participantIds.filter((participantId) => participantId.toLowerCase() !== normalizedAgentId);
    if (nextParticipants.length === topic.participantIds.length) return topic;
    topic.participantIds = nextParticipants;
    topic.updatedAt = now();
    await this.persist();
    this.emit("topics", topic.id);
    return topic;
  }

  async createTopic(input: Pick<Topic, "title" | "description">) {
    await this.ensureLoaded();
    const createdAt = now();
    const id = randomUUID();
    const usedTopicMentionKeys = new Set(this.snapshot.topics.map((topic) => topic.mentionKey.toLowerCase()));
    const topic: Topic = {
      id,
      mentionKey: uniqueTopicMentionKey(input.title, usedTopicMentionKeys, id),
      ...input,
      createdAt,
      updatedAt: createdAt,
      messageCount: 0,
      participantIds: [],
    };
    this.snapshot.topics.push(topic);
    await this.persist();
    this.emit("topics", topic.id);
    return topic;
  }

  async updateTopic(id: string, input: { title?: string; description?: string }) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === id);
    if (!topic) return undefined;

    const nextTitle = input.title !== undefined ? input.title.trim() : topic.title;
    const nextDescription = input.description !== undefined ? input.description.trim() : topic.description;
    let changed = false;
    let agentsChanged = false;

    if (nextTitle !== topic.title) {
      topic.title = nextTitle;
      const usedTopicMentionKeys = new Set(
        this.snapshot.topics
          .filter((candidate) => candidate.id !== id)
          .map((candidate) => candidate.mentionKey.toLowerCase()),
      );
      topic.mentionKey = uniqueTopicMentionKey(nextTitle, usedTopicMentionKeys, topic.id);
      for (const agent of this.snapshot.agents) {
        if (agent.activeTopicId === id && agent.activeTopicTitle !== nextTitle) {
          agent.activeTopicTitle = nextTitle;
          agentsChanged = true;
        }
      }
      changed = true;
    }

    if (nextDescription !== topic.description) {
      topic.description = nextDescription;
      changed = true;
    }

    if (!changed) return topic;
    topic.updatedAt = now();
    await this.persist();
    this.emit("topics", topic.id);
    if (agentsChanged) this.emit("agents");
    return topic;
  }

  /** Everything in it is kept, and its date does not change: it goes back to its place when it is restored. */
  async setTopicArchived(id: string, archived: boolean) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === id);
    if (!topic || Boolean(topic.archivedAt) === archived) return topic;
    topic.archivedAt = archived ? now() : undefined;
    await this.persist();
    this.emit("topics", id);
    return topic;
  }

  async resetTopic(id: string) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === id);
    if (!topic) return undefined;
    await this.removeTopicAttachments(id);
    this.snapshot.messages = this.snapshot.messages.filter((message) => message.topicId !== id);
    this.messagesByTopic.delete(id);
    this.snapshot.tasks = this.snapshot.tasks.filter((task) => task.topicId !== id);
    this.snapshot.authorizations = this.snapshot.authorizations.filter((authorization) => authorization.topicId !== id);
    topic.messageCount = 0;
    topic.updatedAt = now();
    await this.persist();
    this.emit("topics", id);
    this.emit("messages", id);
    this.emit("tasks", id);
    this.emit("authorizations", id);
    return topic;
  }

  /** Also deletes the given agents, as long as this topic is the only one they sit in. */
  async deleteTopic(id: string, agentIds: string[] = []) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === id);
    if (!topic) return false;
    await this.removeTopicAttachments(id);
    this.snapshot.topics = this.snapshot.topics.filter((candidate) => candidate.id !== id);
    const seatedHere = new Set(topic.participantIds.map((participantId) => participantId.toLowerCase()));
    const seatedElsewhere = new Set(this.snapshot.topics.flatMap((candidate) => candidate.participantIds.map((participantId) => participantId.toLowerCase())));
    const removedAgentIds = new Set(agentIds.map((agentId) => agentId.toLowerCase()).filter((agentId) => seatedHere.has(agentId) && !seatedElsewhere.has(agentId)));
    const removedAgents = this.snapshot.agents.filter((agent) => removedAgentIds.has(agent.id));
    removedAgents.forEach((agent) => this.forgetSession(agent));
    this.snapshot.agents = this.snapshot.agents.filter((agent) => !removedAgentIds.has(agent.id));
    this.snapshot.messages = this.snapshot.messages
      .filter((message) => message.topicId !== id)
      .map((message) => message.topicMentions.some((reference) => reference.topicId === id)
        ? { ...message, topicMentions: message.topicMentions.filter((reference) => reference.topicId !== id) }
        : message);
    this.rebuildMessageIndex();
    this.snapshot.tasks = this.snapshot.tasks.filter((task) => task.topicId !== id);
    this.snapshot.authorizations = this.snapshot.authorizations.filter((authorization) => authorization.topicId !== id);
    let agentsChanged = removedAgents.length > 0;
    for (const agent of this.snapshot.agents) {
      if (agent.activeTopicId === id) {
        agent.activeTopicId = undefined;
        agent.activeTopicTitle = undefined;
        agentsChanged = true;
      }
      if (agent.readUpTo) delete agent.readUpTo[id];
    }
    await this.persist();
    this.emit("topics", id);
    this.emit("messages", id);
    this.emit("tasks", id);
    this.emit("authorizations", id);
    if (agentsChanged) this.emit("agents");
    return true;
  }

  async listMessages(topicId: string, since?: string) {
    await this.ensureLoaded();
    const topicMessages = this.messagesByTopic.get(topicId) ?? [];
    if (!since) return [...topicMessages];
    return topicMessages.filter((message) => message.createdAt > since);
  }

  async getMessage(topicId: string, messageId: string) {
    await this.ensureLoaded();
    return (this.messagesByTopic.get(topicId) ?? []).find((message) => message.id === messageId);
  }

  async listMessagePage(topicId: string, before?: string, limit = 60) {
    await this.ensureLoaded();
    const topicMessages = this.messagesByTopic.get(topicId) ?? [];
    const messages = before ? topicMessages.filter((message) => message.createdAt < before) : topicMessages;
    const firstMessageIndex = Math.max(0, messages.length - limit);

    return {
      messages: messages.slice(firstMessageIndex),
      hasMoreBefore: firstMessageIndex > 0,
    };
  }

  async searchMessages(query: string, options: { topicId?: string; limit?: number } = {}): Promise<MessageSearchResult[]> {
    await this.ensureLoaded();
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const maxResults = Math.min(Math.max(1, options.limit ?? 50), 100);
    const topicsById = new Map(this.snapshot.topics.map((topic) => [topic.id, topic]));
    const results: MessageSearchResult[] = [];

    for (let index = this.snapshot.messages.length - 1; index >= 0; index -= 1) {
      const message = this.snapshot.messages[index];
      if (options.topicId && message.topicId !== options.topicId) continue;
      if (!message.body.toLowerCase().includes(needle) && !message.authorName.toLowerCase().includes(needle)) continue;
      const topic = topicsById.get(message.topicId);
      if (!topic) continue;
      results.push({ message, topicTitle: topic.title, topicMentionKey: topic.mentionKey });
      if (results.length >= maxResults) break;
    }

    return results;
  }

  async addMessage(input: Omit<Message, "id" | "createdAt" | "mentions" | "topicMentions">) {
    await this.ensureLoaded();
    const topic = this.snapshot.topics.find((candidate) => candidate.id === input.topicId);
    if (!topic) throw new Error("Topic not found");
    const addressableBody = stripCode(input.body);
    const mentions = [...addressableBody.matchAll(agentMentionPattern)].map((match) => match[1].toLowerCase());
    const reservedMentions = new Set(["vous", "tous", "all"]);
    const participantIds = new Set(topic.participantIds.map((participantId) => participantId.toLowerCase()));
    participantIds.add(input.authorId.toLowerCase());
    const outsideParticipants = [...new Set(mentions.filter((mention) => !reservedMentions.has(mention) && !participantIds.has(mention)))];
    if (outsideParticipants.length) throw new Error(`Agent(s) not participating in this topic: ${outsideParticipants.join(", ")}`);
    if (input.replyTo?.authorKind === "agent") mentions.push(input.replyTo.authorId.toLowerCase());
    const topicMentions = [...new Set([...addressableBody.matchAll(topicMentionPattern)].map((match) => match[1].toLowerCase()))]
      .flatMap((mentionKey) => {
        const referencedTopic = this.snapshot.topics.find((candidate) => candidate.mentionKey.toLowerCase() === mentionKey);
        return referencedTopic ? [{ topicId: referencedTopic.id, mentionKey: referencedTopic.mentionKey, title: referencedTopic.title }] : [];
      });
    const latestCreatedAt = this.snapshot.messages.at(-1)?.createdAt;
    const currentTimestamp = now();
    // Cursors use a timestamp comparison. Make message timestamps strictly increasing so two
    // consecutive posts in the same millisecond cannot make a later message invisible to `since`.
    const createdAt = latestCreatedAt && latestCreatedAt >= currentTimestamp
      ? new Date(new Date(latestCreatedAt).getTime() + 1).toISOString()
      : currentTimestamp;
    const message: Message = { ...input, id: randomUUID(), mentions: [...new Set(mentions)], topicMentions, createdAt };
    this.snapshot.messages.push(message);
    const topicList = this.messagesByTopic.get(message.topicId);
    if (topicList) topicList.push(message);
    else this.messagesByTopic.set(message.topicId, [message]);
    topic.updatedAt = message.createdAt;
    topic.messageCount += 1;
    // The user is back in this topic.
    if (input.authorKind === "human") topic.archivedAt = undefined;
    if (input.authorKind !== "system") topic.participantIds = [...new Set([...topic.participantIds, input.authorId])];
    await this.persist();
    this.emit("messages", topic.id);
    this.emit("topics", topic.id);
    return message;
  }

  async saveAttachment(topicId: string, file: File) {
    await this.ensureLoaded();
    if (!this.snapshot.topics.some((topic) => topic.id === topicId)) throw new Error("Topic not found");
    const id = randomUUID();
    const attachment: Attachment = {
      id, topicId, name: file.name || "media", mediaType: file.type || "application/octet-stream",
      size: file.size, createdAt: now(),
    };
    await mkdir(this.mediaDirectory, { recursive: true });
    await writeFile(join(this.mediaDirectory, id), Buffer.from(await file.arrayBuffer()));
    this.snapshot.attachments.push(attachment);
    await this.persist();
    return attachment;
  }

  async getAttachment(id: string) {
    await this.ensureLoaded();
    const attachment = this.snapshot.attachments.find((candidate) => candidate.id === id);
    if (!attachment) return undefined;
    try {
      return { attachment, data: await readFile(join(this.mediaDirectory, id)) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
      throw error;
    }
  }

  async deleteAttachment(id: string) {
    await this.ensureLoaded();
    const index = this.snapshot.attachments.findIndex((candidate) => candidate.id === id);
    if (index < 0) return false;
    const attachment = this.snapshot.attachments[index];
    if (attachment.messageId) throw new Error("Attached file cannot be deleted");
    await unlink(join(this.mediaDirectory, id)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    this.snapshot.attachments.splice(index, 1);
    await this.persist();
    return true;
  }

  async attachToMessage(messageId: string, attachmentIds: string[]) {
    await this.ensureLoaded();
    const message = this.snapshot.messages.find((candidate) => candidate.id === messageId);
    if (!message) throw new Error("Message not found");
    const attachments = this.snapshot.attachments.filter((attachment) => attachmentIds.includes(attachment.id) && attachment.topicId === message.topicId);
    for (const attachment of attachments) attachment.messageId = messageId;
    message.attachments = attachments;
    await this.persist();
    this.emit("messages", message.topicId);
    return message;
  }

  private async removeTopicAttachments(topicId: string) {
    const attachments = this.snapshot.attachments.filter((attachment) => attachment.topicId === topicId);
    await Promise.all(attachments.map((attachment) => unlink(join(this.mediaDirectory, attachment.id)).catch(() => undefined)));
    this.snapshot.attachments = this.snapshot.attachments.filter((attachment) => attachment.topicId !== topicId);
  }

  async listAgents() {
    await this.ensureLoaded();
    return this.snapshot.agents.map((agent) => activeAgentStatuses.has(agent.status) && !hasFreshPresence(agent)
      ? { ...agent, status: "away" as const, activeTopicId: undefined, activeTopicTitle: undefined }
      : agent);
  }

  async getAgent(id: string) {
    await this.ensureLoaded();
    const normalizedId = id.trim().toLowerCase();
    return this.snapshot.agents.find((agent) => agent.id === normalizedId);
  }

  async registerAgent(input: Pick<Agent, "id" | "name" | "model" | "sessionId" | "status" | "activeTopicId" | "activeTopicTitle"> & { claimSession?: boolean; takeover?: boolean }) {
    await this.ensureLoaded();
    const normalizedInput = {
      id: input.id.trim().toLowerCase(),
      name: input.name.trim(),
      model: input.model?.trim() || undefined,
      sessionId: input.sessionId?.trim() || undefined,
      status: input.status,
      activeTopicId: input.activeTopicId,
      activeTopicTitle: input.activeTopicTitle,
    };
    const found = this.snapshot.agents.find((agent) => agent.id === normalizedInput.id);
    const sessionSuperseded = Boolean(found?.sessionId && found.sessionId !== normalizedInput.sessionId && !input.claimSession);
    const activeSessionCannotBeClaimed = Boolean(
      found?.sessionId
      && found.sessionId !== normalizedInput.sessionId
      && input.claimSession
      && !input.takeover
      && hasFreshPresence(found),
    );
    if (found && (sessionSuperseded || activeSessionCannotBeClaimed)) return found;
    const agent: Agent = { ...normalizedInput, lastSeenAt: now() };
    // Only turning to a topic gives a seat: repeating it must not bring back an agent that the user removed.
    const joinedTopicId = agent.status !== "offline" && agent.activeTopicId !== found?.activeTopicId ? agent.activeTopicId : undefined;
    if (found) {
      const wasStale = activeAgentStatuses.has(found.status) && !hasFreshPresence(found);
      const nextSessionId = agent.sessionId ? agent.sessionId : input.claimSession ? undefined : found.sessionId;
      const nextModel = agent.model ?? found.model;
      const durableChanged = found.name !== agent.name
        || found.sessionId !== nextSessionId
        || found.status !== agent.status
        || found.activeTopicId !== agent.activeTopicId
        || found.activeTopicTitle !== agent.activeTopicTitle
        || found.model !== nextModel;

      Object.assign(found, {
        name: agent.name,
        ...(agent.sessionId ? { sessionId: agent.sessionId } : input.claimSession ? { sessionId: undefined } : {}),
        status: agent.status,
        activeTopicId: agent.activeTopicId,
        activeTopicTitle: agent.activeTopicTitle,
        lastSeenAt: agent.lastSeenAt,
        // A connected process answers from now on.
        conversation: undefined,
        // Another process may be an older version, which never tells what it reads.
        ...(found.sessionId !== nextSessionId ? { readUpTo: undefined } : {}),
        ...(agent.model ? { model: agent.model } : {}),
      });
      if (durableChanged) {
        await this.persist();
      }
      if (durableChanged || wasStale) {
        this.emit("agents");
      }
      await this.seatIn(joinedTopicId, agent.id);
      return found;
    }

    // The listener of a deleted agent keeps announcing itself until it notices: only a new registration brings it back.
    if (!input.claimSession && this.deletedSessions.has(`${agent.id}:${agent.sessionId}`)) return { ...agent, status: "offline" as const };
    this.snapshot.agents.push(agent);
    await this.persist();
    this.emit("agents");
    await this.seatIn(joinedTopicId, agent.id);
    return agent;
  }

  /** The messages of a topic reached the agent, up to this one. */
  async markRead(agentId: string, topicId: string, readUpTo: string, sessionId?: string) {
    const agent = await this.getAgent(agentId);
    if (!agent || !this.snapshot.topics.some((topic) => topic.id === topicId)) return undefined;
    if (agent.sessionId && agent.sessionId !== sessionId) return agent;
    if ((agent.readUpTo?.[topicId] ?? "") >= readUpTo) return agent;
    agent.readUpTo = { ...agent.readUpTo, [topicId]: readUpTo };
    await this.persist();
    this.emit("agents");
    return agent;
  }

  /** The topic may have been deleted in the meantime. */
  private async seatIn(topicId: string | undefined, agentId: string) {
    if (topicId && this.snapshot.topics.some((topic) => topic.id === topicId)) await this.addParticipant(topicId, agentId);
  }

  private forgetSession({ id, sessionId }: Agent) {
    if (sessionId) this.deletedSessions.add(`${id}:${sessionId}`);
  }

  /** Give a saved conversation a seat in a topic, under a name that no other agent uses. */
  async seatConversation(topicId: string, id: string, name: string, conversation: NonNullable<Agent["conversation"]>) {
    await this.ensureLoaded();
    if (!this.snapshot.topics.some((topic) => topic.id === topicId)) throw new Error("Topic not found");
    if (reservedAgentIds.has(id)) throw new Error("This name cannot be used");
    const seated = this.snapshot.agents.find((agent) => agent.conversation?.id === conversation.id);
    const found = this.snapshot.agents.find((agent) => agent.id === id);
    if (found && found !== seated) throw new Error("This name is already used");
    if (seated && !found) throw new Error("This conversation is already an agent");
    if (found) Object.assign(found, { name, conversation, ...(found.status === "offline" ? { status: "listening" } : {}), lastSeenAt: now() });
    else this.snapshot.agents.push({ id, name, status: "listening", conversation, lastSeenAt: now() });
    await this.persist();
    this.emit("agents");
    return this.addParticipant(topicId, id);
  }

  /** Without a level, the tool chooses. It counts from the next answer. */
  async setConversationEffort(agentId: string, effort?: string) {
    const agent = await this.getAgent(agentId);
    if (!agent?.conversation) throw new Error("Agent conversation not found");
    agent.conversation = { ...agent.conversation, effort };
    await this.persist();
    this.emit("agents");
    return agent;
  }

  /** Whether its own tool holds this conversation, so that the table does not show it as available. */
  async setConversationOpen(agentId: string, open: boolean) {
    const agent = await this.getAgent(agentId);
    if (!agent?.conversation || Boolean(agent.conversation.open) === open) return;
    agent.conversation = { ...agent.conversation, open: open || undefined };
    await this.persist();
    this.emit("agents");
  }

  /** The tool of a new agent created its conversation: it is called by its real identifier from now on. */
  async setConversationCreated(agentId: string, temporaryId: string, id: string) {
    const agent = await this.getAgent(agentId);
    if (agent?.conversation?.id !== temporaryId) return;
    agent.conversation = { ...agent.conversation, id, fresh: undefined };
    await this.persist();
    this.emit("agents");
  }

  /** The topic whose answer a conversation is preparing, or nothing when it is at rest. A disconnected one stays so at the end. */
  async setConversationActivity(id: string, topic?: Topic) {
    const agent = await this.getAgent(id);
    if (!agent?.conversation || (!topic && agent.status === "offline")) return;
    Object.assign(agent, { status: topic ? "working" : "listening", activeTopicId: topic?.id, activeTopicTitle: topic?.title, lastSeenAt: now() });
    await this.persist();
    this.emit("agents");
  }

  async disconnectAgent(id: string, sessionId?: string) {
    await this.ensureLoaded();
    const agent = this.snapshot.agents.find((candidate) => candidate.id === id);
    if (!agent) return undefined;
    if (sessionId && agent.sessionId && agent.sessionId !== sessionId) return agent;
    agent.status = "offline";
    agent.activeTopicId = undefined;
    agent.activeTopicTitle = undefined;
    agent.lastSeenAt = now();
    await this.persist();
    this.emit("agents");
    return agent;
  }

  async deleteAgent(id: string) {
    await this.ensureLoaded();
    const normalizedAgentId = id.trim().toLowerCase();
    if (reservedAgentIds.has(normalizedAgentId)) throw new Error("Reserved agents cannot be deleted");
    const agent = this.snapshot.agents.find((candidate) => candidate.id === normalizedAgentId);
    if (!agent) return undefined;
    if (agent.status !== "offline") throw new Error("Only disconnected agents can be deleted");

    const updatedAt = now();
    let topicsChanged = false;
    this.forgetSession(agent);
    this.snapshot.agents = this.snapshot.agents.filter((candidate) => candidate.id !== normalizedAgentId);
    this.snapshot.topics = this.snapshot.topics.map((topic) => {
      const participantIds = topic.participantIds.filter((participantId) => participantId.toLowerCase() !== normalizedAgentId);
      if (participantIds.length === topic.participantIds.length) return topic;
      topicsChanged = true;
      return { ...topic, participantIds, updatedAt };
    });
    await this.persist();
    this.emit("agents");
    if (topicsChanged) this.emit("topics");
    return agent;
  }

  async listTasks(filters: { topicId?: string; assignedAgentId?: string; activeOnly?: boolean } = {}) {
    await this.ensureLoaded();
    const terminalStatuses: TaskStatus[] = ["completed", "failed", "cancelled"];
    return this.snapshot.tasks
      .filter((task) => !filters.topicId || task.topicId === filters.topicId)
      .filter((task) => !filters.assignedAgentId || task.assignedAgentId === filters.assignedAgentId)
      .filter((task) => !filters.activeOnly || (!task.archivedAt && !terminalStatuses.includes(task.status)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getTask(id: string) {
    await this.ensureLoaded();
    return this.snapshot.tasks.find((task) => task.id === id);
  }

  async createTask(input: {
    topicId: string; title: string; description: string; requestedBy: string;
    assignedAgentId?: string; clientRequestId?: string;
  }) {
    await this.ensureLoaded();
    if (!this.snapshot.topics.some((topic) => topic.id === input.topicId)) throw new Error("Topic not found");
    if (input.clientRequestId) {
      const existing = this.snapshot.tasks.find((task) => task.clientRequestId === input.clientRequestId);
      if (existing) return existing;
    }
    const createdAt = now();
    const task: ConsiliumTask = {
      id: randomUUID(), ...input, status: "pending", progress: 0, createdAt, updatedAt: createdAt,
      instructions: [], approvals: [],
    };
    this.snapshot.tasks.push(task);
    await this.persist();
    this.emit("tasks", task.topicId);
    return task;
  }

  async claimTask(id: string, agentId: string, workerId?: string) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === id);
    if (!task) return undefined;
    if (!["pending", "waiting_for_input"].includes(task.status)) throw new Error(`Task cannot be claimed from ${task.status}`);
    if (task.assignedAgentId && task.assignedAgentId !== agentId) throw new Error("Task is assigned to another agent");
    task.assignedAgentId = agentId;
    task.workerId = workerId;
    task.status = "claimed";
    task.updatedAt = now();
    await this.persist();
    this.emit("tasks", task.topicId);
    return task;
  }

  async updateTask(id: string, input: { status?: TaskStatus; progress?: number; result?: string; error?: string; workerId?: string }) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === id);
    if (!task) return undefined;
    if (input.status) task.status = input.status;
    if (input.progress !== undefined) task.progress = Math.max(0, Math.min(100, input.progress));
    if (input.result !== undefined) task.result = input.result;
    if (input.error !== undefined) task.error = input.error;
    if (input.workerId !== undefined) task.workerId = input.workerId;
    task.updatedAt = now();
    await this.persist();
    this.emit("tasks", task.topicId);
    return task;
  }

  async addTaskInstruction(id: string, input: { authorId: string; authorName: string; body: string }) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === id);
    if (!task) return undefined;
    task.instructions.push({ id: randomUUID(), taskId: id, ...input, createdAt: now() });
    if (task.status === "waiting_for_input") task.status = "pending";
    task.updatedAt = now();
    await this.persist();
    this.emit("tasks", task.topicId);
    return task;
  }

  async requestApproval(id: string, input: { requestedBy: string; action: string; details: string; riskLevel: RiskLevel }) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === id);
    if (!task) return undefined;
    const approval: ApprovalRequest = {
      id: randomUUID(), taskId: id, ...input, status: "pending", createdAt: now(),
    };
    task.approvals.push(approval);
    task.status = "awaiting_approval";
    task.updatedAt = approval.createdAt;
    await this.persist();
    this.emit("tasks", task.topicId);
    return { task, approval };
  }

  async resolveApproval(taskId: string, approvalId: string, input: { decision: "approved" | "rejected"; resolvedBy: string; decisionNote?: string }) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === taskId);
    const approval = task?.approvals.find((candidate) => candidate.id === approvalId);
    if (!task || !approval) return undefined;
    if (approval.status !== "pending") throw new Error("Approval has already been resolved");
    approval.status = input.decision;
    approval.resolvedAt = now();
    approval.resolvedBy = input.resolvedBy;
    approval.decisionNote = input.decisionNote;
    task.status = input.decision === "approved" ? "pending" : "waiting_for_input";
    task.updatedAt = approval.resolvedAt;
    await this.persist();
    this.emit("tasks", task.topicId);
    return { task, approval };
  }

  async cancelTask(id: string, requestedBy: string) {
    const task = await this.updateTask(id, { status: "cancelled", error: `Cancelled by ${requestedBy}` });
    return task;
  }

  async archiveTask(id: string) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === id);
    if (!task) return undefined;
    task.archivedAt ??= now();
    task.updatedAt = now();
    await this.persist();
    this.emit("tasks", task.topicId);
    return task;
  }

  async unarchiveTask(id: string) {
    await this.ensureLoaded();
    const task = this.snapshot.tasks.find((candidate) => candidate.id === id);
    if (!task) return undefined;
    delete task.archivedAt;
    task.updatedAt = now();
    await this.persist();
    this.emit("tasks", task.topicId);
    return task;
  }

  async deleteTask(id: string) {
    await this.ensureLoaded();
    const taskIndex = this.snapshot.tasks.findIndex((candidate) => candidate.id === id);
    if (taskIndex < 0) return false;
    const [removed] = this.snapshot.tasks.splice(taskIndex, 1);
    await this.persist();
    this.emit("tasks", removed.topicId);
    return true;
  }

  async listAuthorizations(topicId: string) {
    await this.ensureLoaded();
    return this.snapshot.authorizations
      .filter((authorization) => authorization.topicId === topicId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getAuthorization(id: string) {
    await this.ensureLoaded();
    return this.snapshot.authorizations.find((authorization) => authorization.id === id);
  }

  async createAuthorization(input: Pick<AuthorizationRequest, "topicId" | "kind" | "action" | "details" | "requestedBy" | "requestedByName">) {
    await this.ensureLoaded();
    if (!this.snapshot.topics.some((topic) => topic.id === input.topicId)) throw new Error("Topic not found");
    const authorization: AuthorizationRequest = {
      id: randomUUID(), ...input, status: "pending", createdAt: now(),
    };
    this.snapshot.authorizations.push(authorization);
    await this.persist();
    this.emit("authorizations", authorization.topicId);
    return authorization;
  }

  async resolveAuthorization(id: string, input: { decision: "approved" | "rejected"; resolvedBy: string; decisionNote?: string }) {
    await this.ensureLoaded();
    const authorization = this.snapshot.authorizations.find((candidate) => candidate.id === id);
    if (!authorization) return undefined;
    if (authorization.status !== "pending") throw new Error("Authorization has already been resolved");
    authorization.status = input.decision;
    authorization.resolvedAt = now();
    authorization.resolvedBy = input.resolvedBy;
    authorization.decisionNote = input.decisionNote;
    await this.persist();
    this.emit("authorizations", authorization.topicId);
    return authorization;
  }

  async consumeAuthorization(id: string, input: { topicId: string; requestedBy: string; kind: string }) {
    await this.ensureLoaded();
    const authorization = this.snapshot.authorizations.find((candidate) => candidate.id === id);
    if (!authorization) return undefined;
    if (authorization.status !== "approved") throw new Error("Authorization has not been approved");
    if (authorization.consumedAt) throw new Error("Authorization has already been used");
    if (authorization.topicId !== input.topicId || authorization.requestedBy !== input.requestedBy || authorization.kind !== input.kind) {
      throw new Error("Authorization does not cover this action");
    }
    authorization.consumedAt = now();
    await this.persist();
    this.emit("authorizations", authorization.topicId);
    return authorization;
  }
}
