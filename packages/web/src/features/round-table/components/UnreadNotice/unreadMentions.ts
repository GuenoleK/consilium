import type { Agent, Message } from "@consilium/core";

const everyone = new Set(["all", "tous"]);

/**
 * The agents that have not received the last message the user addressed to them, by message.
 * An agent that never told what it reads in this topic is left out: nothing is known about it.
 */
export const unreadMentions = (messages: Message[], agents: Agent[]) => {
  const unread = new Map<string, Agent[]>();
  for (const agent of agents) {
    if (agent.status === "offline") continue;
    const message = messages.filter(({ authorKind, mentions }) =>
      authorKind === "human" && mentions.some((mention) => mention === agent.id || everyone.has(mention))).at(-1);
    if (!message) continue;
    const readUpTo = agent.readUpTo?.[message.topicId];
    if (!readUpTo || readUpTo >= message.createdAt) continue;
    unread.set(message.id, [...(unread.get(message.id) ?? []), agent]);
  }
  return unread;
};
