import type { AgentModel, Conversation } from "@consilium/core";

/** What the user chose for the agent; its tool decides on the rest. */
export interface ConversationChoices { cwd: string; model?: string; effort?: string }

/** What Consilium needs from an agent tool to call one of its saved conversations. */
export interface ConversationTool {
  /** Most recent first; empty when the tool is not installed. */
  list(): Promise<Conversation[]>;
  /** The models the user can choose for a new conversation; undefined when the tool is not installed. */
  models(): Promise<AgentModel[] | undefined>;
  /** Whether a program holds this conversation right now: two of them must never write in it. */
  isOpen(id: string): Promise<boolean>;
  /**
   * Continue the conversation with this text and return its answer. It may only read.
   * Throws `ConversationOpenError` when the tool itself finds the conversation in use.
   */
  ask(conversation: ConversationChoices & { id: string }, prompt: string, signal: AbortSignal): Promise<string>;
  /** Create a conversation with this text, under the same limits. `name` is a mention key: safe as an argument. */
  start(conversation: ConversationChoices & { name: string }, prompt: string, signal: AbortSignal): Promise<{ id: string; answer: string }>;
}

export type ConversationTools = Record<Conversation["tool"], ConversationTool>;

export class ConversationOpenError extends Error {}

export const conversationListLimit = 300;
export const conversationAnswerTimeoutMs = 10 * 60_000;
export const conversationId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Names of models and of their levels are the only stored text that becomes an argument. */
export const modelName = /^[a-z][\w.-]*$/i;

export const firstLine = (text: string) => text.trim().split("\n")[0].trim().slice(0, 100);
