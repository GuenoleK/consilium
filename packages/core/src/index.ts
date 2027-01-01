import { z } from "zod";

/** Version of the whole application: a site left running by an older version is replaced by a newer one. */
export const CONSILIUM_VERSION = "0.4.7";

export const AGENT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
export const agentIdSchema = z.string().trim().toLowerCase().regex(AGENT_ID_PATTERN);
export const MAX_ATTACHMENT_MB = 25;
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;
export const MAX_TOPIC_TITLE_LENGTH = 120;
export const MAX_TOPIC_DESCRIPTION_LENGTH = 500;
export const MAX_MESSAGE_BODY_LENGTH = 100_000;

export const participantKindSchema = z.enum(["human", "agent", "system"]);
export const agentStatusSchema = z.enum(["online", "listening", "working", "away", "offline"]);
export const agentPresenceStaleAfterMs = 90_000;
export const taskStatusSchema = z.enum(["pending", "claimed", "running", "awaiting_approval", "waiting_for_input", "completed", "failed", "cancelled"]);
export const approvalStatusSchema = z.enum(["pending", "approved", "rejected"]);
export const authorizationStatusSchema = z.enum(["pending", "approved", "rejected"]);
export const riskLevelSchema = z.enum(["free", "confirmation", "restricted"]);

export const attachmentSchema = z.object({
  id: z.string(),
  messageId: z.string().optional(),
  topicId: z.string(),
  name: z.string(),
  mediaType: z.string(),
  size: z.number().int().nonnegative(),
  createdAt: z.string(),
});

export const topicReferenceSchema = z.object({
  topicId: z.string(),
  mentionKey: z.string(),
  title: z.string(),
});

export const topicSchema = z.object({
  id: z.string(),
  mentionKey: z.string(),
  title: z.string(),
  description: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messageCount: z.number().int().nonnegative(),
  participantIds: z.array(z.string()),
  /** Put aside by the user: kept whole, but out of the list. */
  archivedAt: z.string().datetime().optional(),
});

export const messageReferenceSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  authorKind: participantKindSchema,
  body: z.string(),
});

/** The agent tools whose saved conversations can be called. */
export const conversationToolSchema = z.enum(["claude", "codex", "antigravity"]);

/** A model of an agent tool, with its levels of reasoning, if any. */
export const agentModelSchema = z.object({ id: z.string(), name: z.string(), efforts: z.array(z.string()) });

/** A tool found on this computer, with the models it lets the user choose from: none when it only has its default one. */
export const agentToolSchema = z.object({
  tool: conversationToolSchema,
  models: z.array(agentModelSchema),
  /** For its default model: the levels that all its models with levels accept. */
  efforts: z.array(z.string()),
});

/** Something Consilium itself says in a topic; the interface shows it in the language of the user. */
export const messageNoticeSchema = z.object({
  code: z.enum(["conversation-open", "conversation-remote", "conversation-failed"]),
  agentName: z.string(),
  tool: conversationToolSchema.optional(),
  detail: z.string().optional(),
});

export const messageSchema = z.object({
  id: z.string(),
  topicId: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  authorKind: participantKindSchema,
  body: z.string(),
  mentions: z.array(z.string()),
  topicMentions: z.array(topicReferenceSchema),
  attachments: z.array(attachmentSchema),
  replyTo: messageReferenceSchema.optional(),
  notice: messageNoticeSchema.optional(),
  createdAt: z.string(),
});

/** A saved conversation of an agent tool, which Consilium can wake up. */
export const conversationSchema = z.object({
  tool: conversationToolSchema,
  id: z.string().uuid(),
  title: z.string(),
  cwd: z.string(),
  updatedAt: z.string(),
  /** Another program is using it. */
  open: z.boolean(),
  /** Its tool lets no other program resume it: it can only join by itself, when the user asks it there. */
  inviteOnly: z.boolean().optional(),
});

export const agentSchema = z.object({
  id: z.string(),
  name: z.string(),
  model: z.string().optional(),
  sessionId: z.string().optional(),
  status: agentStatusSchema,
  activeTopicId: z.string().optional(),
  activeTopicTitle: z.string().optional(),
  /** Set when the agent is a saved conversation woken up by Consilium, not a connected process. */
  conversation: conversationSchema.pick({ tool: true, id: true, title: true, cwd: true }).extend({
    /** Chosen by the user for an agent created from Consilium. */
    model: z.string().optional(),
    effort: z.string().optional(),
    /** Its tool creates it with the first message, and only then gives its real identifier. */
    fresh: z.boolean().optional(),
    /** It is open in its own tool: Consilium cannot wake it up for now. */
    open: z.boolean().optional(),
  }).optional(),
  lastSeenAt: z.string(),
  /** For each topic, the time of the last message that reached the agent. A topic is missing until the agent tells. */
  readUpTo: z.record(z.string(), z.string()).optional(),
});

export const taskInstructionSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  body: z.string(),
  createdAt: z.string(),
});

export const approvalRequestSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  requestedBy: z.string(),
  action: z.string(),
  details: z.string(),
  riskLevel: riskLevelSchema,
  status: approvalStatusSchema,
  createdAt: z.string(),
  resolvedAt: z.string().optional(),
  resolvedBy: z.string().optional(),
  decisionNote: z.string().optional(),
});

export const authorizationRequestSchema = z.object({
  id: z.string(),
  topicId: z.string(),
  kind: z.string().min(1).max(80),
  action: z.string(),
  details: z.string(),
  requestedBy: z.string(),
  requestedByName: z.string(),
  status: authorizationStatusSchema,
  createdAt: z.string(),
  resolvedAt: z.string().optional(),
  resolvedBy: z.string().optional(),
  decisionNote: z.string().optional(),
  consumedAt: z.string().optional(),
});

export const taskSchema = z.object({
  id: z.string(),
  clientRequestId: z.string().optional(),
  topicId: z.string(),
  title: z.string(),
  description: z.string(),
  requestedBy: z.string(),
  assignedAgentId: z.string().optional(),
  workerId: z.string().optional(),
  status: taskStatusSchema,
  progress: z.number().int().min(0).max(100),
  result: z.string().optional(),
  error: z.string().optional(),
  archivedAt: z.string().datetime().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  instructions: z.array(taskInstructionSchema),
  approvals: z.array(approvalRequestSchema),
});

export type Topic = z.infer<typeof topicSchema>;
export type Message = z.infer<typeof messageSchema>;
export type MessageNotice = z.infer<typeof messageNoticeSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationToolId = z.infer<typeof conversationToolSchema>;
export type AgentModel = z.infer<typeof agentModelSchema>;
export type AgentTool = z.infer<typeof agentToolSchema>;
export type TopicReference = z.infer<typeof topicReferenceSchema>;
export type Agent = z.infer<typeof agentSchema>;
export type Attachment = z.infer<typeof attachmentSchema>;
export type ConsiliumTask = z.infer<typeof taskSchema>;
export type TaskInstruction = z.infer<typeof taskInstructionSchema>;
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;
export type AuthorizationRequest = z.infer<typeof authorizationRequestSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type RiskLevel = z.infer<typeof riskLevelSchema>;

export type ConsiliumEventType = "topics" | "messages" | "agents" | "tasks" | "authorizations";

export interface ConsiliumEvent {
  type: ConsiliumEventType;
  topicId?: string;
  at: string;
}

export interface MessageSearchResult {
  message: Message;
  topicTitle: string;
  topicMentionKey: string;
}

export interface ConsiliumSnapshot {
  topics: Topic[];
  messages: Message[];
  agents: Agent[];
  attachments: Attachment[];
  tasks: ConsiliumTask[];
  authorizations: AuthorizationRequest[];
}
