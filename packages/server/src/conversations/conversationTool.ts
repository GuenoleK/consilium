import type { Conversation } from "@consilium/core";

/** What Consilium needs from an agent tool to call one of its saved conversations. */
export interface ConversationTool {
  /** Most recent first; empty when the tool is not installed. */
  list(): Promise<Conversation[]>;
  /** Whether a program holds this conversation right now: two of them must never write in it. */
  isOpen(id: string): Promise<boolean>;
  /**
   * Continue the conversation with this text and return its answer. It may only read.
   * Throws `ConversationOpenError` when the tool itself finds the conversation in use.
   */
  ask(conversation: { id: string; cwd: string }, prompt: string, signal: AbortSignal): Promise<string>;
}

export type ConversationTools = Record<Conversation["tool"], ConversationTool>;

export class ConversationOpenError extends Error {}

export const conversationListLimit = 300;
export const conversationAnswerTimeoutMs = 10 * 60_000;
export const conversationId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Model names are the only stored text that becomes an argument. */
export const modelName = /^[a-z][\w.-]*$/i;

export const firstLine = (text: string) => text.trim().split("\n")[0].trim().slice(0, 100);
