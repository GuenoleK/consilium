import type { Agent, Topic } from "@consilium/core";

const maxIdLength = 32;
const maxNameLength = 80;

export interface TakenIdentity {
  /** Where the agent that already uses the id sits, so that a conversation can tell whether it is its own work. */
  topics: string[];
  suggestedId: string;
  suggestedName: string;
}

/**
 * Whether an id already belongs to an agent, which a new conversation would then replace: it would get
 * that agent's seats and messages. The session cannot tell a new conversation apart, because some tools
 * (Antigravity) share one MCP process between all theirs, and a restart changes it. Only the conversation
 * knows, so it has to say that it continues. An agent that left without any seat frees its id.
 */
export const findTakenIdentity = (agents: Agent[], topics: Topic[], id: string, name: string): TakenIdentity | undefined => {
  const agent = agents.find((candidate) => candidate.id === id);
  if (!agent) return undefined;
  const seats = topics.filter((topic) => topic.participantIds.some((participantId) => participantId.toLowerCase() === id));
  if (!seats.length && (agent.status === "offline" || agent.status === "away")) return undefined;

  // A deleted agent may still be named in a topic.
  const used = new Set([...agents.map((candidate) => candidate.id), ...topics.flatMap((topic) => topic.participantIds.map((participantId) => participantId.toLowerCase()))]);
  let number = 2;
  const numbered = () => `${id.slice(0, maxIdLength - `-${number}`.length)}-${number}`;
  while (used.has(numbered())) number += 1;
  return {
    topics: seats.map((topic) => topic.title),
    suggestedId: numbered(),
    suggestedName: `${name.slice(0, maxNameLength - ` ${number}`.length)} ${number}`,
  };
};
