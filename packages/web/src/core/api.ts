import type { Agent, AgentTool, Attachment, AuthorizationRequest, ConsiliumTask, Conversation, Message, MessageSearchResult, Topic } from "@consilium/core";

export interface MessagePage {
  messages: Message[];
  hasMoreBefore: boolean;
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

// Protocol identity of the human participant: `@vous` is the mention agents use to address
// them, so these values stay stable whatever the UI language. The UI shows `common.you`.
export const HUMAN_AUTHOR_NAME = "Vous";
export const HUMAN_MENTION = "vous";
const baseUrl = import.meta.env.VITE_CONSILIUM_API_URL || "/api";

async function parseErrorMessage(response: Response): Promise<string> {
  const raw = await response.text();
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (typeof parsed.error === "string" && parsed.error) return parsed.error;
  } catch {
    // Keep raw text fallback.
  }
  return raw || `HTTP ${response.status}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (!response.ok) throw new ApiError(response.status, await parseErrorMessage(response));
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const api = {
  eventsUrl: () => `${baseUrl}/events`,
  topics: () => request<Topic[]>("/topics"),
  messages: (topicId: string, options: { before?: string; limit?: number } = {}) => {
    const query = new URLSearchParams({ limit: String(options.limit ?? 60) });
    if (options.before) query.set("before", options.before);
    return request<MessagePage>(`/topics/${topicId}/messages?${query}`);
  },
  messagesSince: (topicId: string, since: string) => request<Message[]>(`/topics/${topicId}/messages?since=${encodeURIComponent(since)}`),
  searchMessages: (q: string, topicId?: string, limit = 30) => {
    const query = new URLSearchParams({ q, limit: String(limit) });
    if (topicId) query.set("topicId", topicId);
    return request<MessageSearchResult[]>(`/search?${query}`);
  },
  agents: () => request<Agent[]>("/agents"),
  conversations: () => request<Conversation[]>("/conversations"),
  callConversation: (topicId: string, { tool, id }: Conversation, agentId: string, name: string) => request<Topic>("/conversations", {
    method: "POST", body: JSON.stringify({ topicId, tool, conversationId: id, agentId, name }),
  }),
  agentTools: () => request<AgentTool[]>("/conversations/tools"),
  setAgentEffort: (agentId: string, effort: string | null) => request<Agent>(`/conversations/agents/${encodeURIComponent(agentId)}`, {
    method: "PATCH", body: JSON.stringify({ effort }),
  }),
  pickFolder: () => request<{ path: string }>("/conversations/folder", { method: "POST" }),
  createAgent: (topicId: string, agent: { tool: AgentTool["tool"]; cwd: string; model?: string; effort?: string; agentId: string; name: string }) => request<Topic>("/conversations/new", {
    method: "POST", body: JSON.stringify({ topicId, ...agent }),
  }),
  createTopic: (title: string, description = "") => request<Topic>("/topics", { method: "POST", body: JSON.stringify({ title, description }) }),
  updateTopic: (topicId: string, input: { title?: string; description?: string }) => request<Topic>(`/topics/${topicId}`, {
    method: "PATCH", body: JSON.stringify(input),
  }),
  addParticipant: (topicId: string, agentId: string) => request<Topic>(`/topics/${topicId}/participants`, {
    method: "POST", body: JSON.stringify({ agentId }),
  }),
  removeParticipant: (topicId: string, agentId: string) => request<Topic>(`/topics/${topicId}/participants/${encodeURIComponent(agentId)}`, {
    method: "DELETE",
  }),
  archiveTopic: (topicId: string, archived: boolean) => request<Topic>(`/topics/${topicId}/${archived ? "archive" : "unarchive"}`, { method: "POST" }),
  resetTopic: (topicId: string) => request<Topic>(`/topics/${topicId}/reset`, { method: "POST" }),
  /** The given agents are deleted too, unless they have joined another topic in the meantime. */
  deleteTopic: (topicId: string, agentIds: string[] = []) =>
    request<void>(`/topics/${topicId}${agentIds.length ? `?${new URLSearchParams(agentIds.map((agentId) => ["agentId", agentId]))}` : ""}`, { method: "DELETE" }),
  sendMessage: (topicId: string, body: string, attachmentIds: string[] = [], replyToId?: string) => request<Message>(`/topics/${topicId}/messages`, {
    method: "POST", body: JSON.stringify({ authorId: "human", authorName: HUMAN_AUTHOR_NAME, authorKind: "human", body, attachmentIds, replyToId }),
  }),
  uploadAttachment: async (topicId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${baseUrl}/topics/${topicId}/attachments`, { method: "POST", body: form });
    if (!response.ok) throw new ApiError(response.status, await parseErrorMessage(response));
    return response.json() as Promise<Attachment>;
  },
  deleteAttachment: (attachmentId: string) => request<void>(`/attachments/${attachmentId}`, { method: "DELETE" }),
  attachmentUrl: (attachmentId: string, download = false) => `${baseUrl}/attachments/${attachmentId}${download ? "?download=1" : ""}`,
  /** A page sent by an agent, served in its own closed box. */
  pageUrl: (attachmentId: string) => `${baseUrl}/attachments/${attachmentId}/page`,
  authorizations: (topicId: string) => request<AuthorizationRequest[]>(`/topics/${topicId}/authorizations`),
  resolveAuthorization: (authorizationId: string, decision: "approved" | "rejected", decisionNote?: string) =>
    request<AuthorizationRequest>(`/authorizations/${authorizationId}/resolve`, {
      method: "POST", body: JSON.stringify({ decision, resolvedBy: "human", decisionNote }),
    }),
  disconnectAgent: (agentId: string) => request<Agent>(`/agents/${agentId}/disconnect`, { method: "POST" }),
  deleteAgent: (agentId: string) => request<void>(`/agents/${agentId}`, { method: "DELETE" }),
  tasks: (topicId: string) => request<ConsiliumTask[]>(`/tasks?topicId=${encodeURIComponent(topicId)}`),
  createTask: (input: { topicId: string; title: string; description: string; assignedAgentId?: string }) =>
    request<ConsiliumTask>("/tasks", { method: "POST", body: JSON.stringify({ ...input, requestedBy: "human" }) }),
  addTaskInstruction: (taskId: string, body: string) => request<ConsiliumTask>(`/tasks/${taskId}/instructions`, {
    method: "POST", body: JSON.stringify({ authorId: "human", authorName: HUMAN_AUTHOR_NAME, body }),
  }),
  resolveApproval: (taskId: string, approvalId: string, decision: "approved" | "rejected", note?: string) =>
    request<{ task: ConsiliumTask }>(`/tasks/${taskId}/approvals/${approvalId}/resolve`, {
      method: "POST", body: JSON.stringify({ decision, resolvedBy: "human", decisionNote: note }),
    }),
  cancelTask: (taskId: string) => request<ConsiliumTask>(`/tasks/${taskId}/cancel`, {
    method: "POST", body: JSON.stringify({ requestedBy: "human" }),
  }),
  archiveTask: (taskId: string) => request<ConsiliumTask>(`/tasks/${taskId}/archive`, { method: "POST" }),
  unarchiveTask: (taskId: string) => request<ConsiliumTask>(`/tasks/${taskId}/unarchive`, { method: "POST" }),
  deleteTask: (taskId: string) => request<void>(`/tasks/${taskId}`, { method: "DELETE" }),
};
