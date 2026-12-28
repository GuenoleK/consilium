import type { Agent, AuthorizationRequest, ConsiliumTask, Message } from "@consilium/core";
import type { TokenMood } from "../AgentToken/AgentToken";
import { HUMAN_ID } from "../AgentToken/agentIdentity";

const same = (left?: string, right?: string) => Boolean(left && right) && left!.toLowerCase() === right!.toLowerCase();
const finished = new Set<ConsiliumTask["status"]>(["completed", "failed", "cancelled"]);

/** The task shown at the centre: the one in progress, else the next to pick up, else the last one if it failed. */
export const centerTask = (tasks: ConsiliumTask[]) => {
  const visible = tasks.filter((task) => !task.archivedAt);
  const open = visible.filter((task) => !finished.has(task.status));
  if (open.length) return open.find((task) => task.status !== "pending") || open[0];
  const latest = visible.reduce<ConsiliumTask | undefined>((last, task) => !last || task.updatedAt > last.updatedAt ? task : last, undefined);
  return latest?.status === "failed" ? latest : undefined;
};

export const agentMood = (agent: Agent, topicId: string | undefined, tasks: ConsiliumTask[], authorizations: AuthorizationRequest[]): TokenMood => {
  if (agent.status === "offline" || agent.status === "away") return "offline";
  const open = tasks.filter((task) => !task.archivedAt && same(task.assignedAgentId, agent.id));
  if (authorizations.some((request) => request.status === "pending" && same(request.requestedBy, agent.id))
    || open.some((task) => task.status === "awaiting_approval" || task.status === "waiting_for_input")) return "waiting";
  if (agent.status === "working" && agent.activeTopicId === topicId) return "thinking";
  if (agent.conversation?.open) return "offline";
  if (open.some((task) => task.status === "claimed" || task.status === "running")) return "working";
  return "idle";
};

export interface Exchange { id: string; from: string; to: string; }

/** Who a message is for, among the agents seated at the table. Answers to the user stay in the conversation. */
export const messageExchanges = (message: Message, seatedIds: string[]): Exchange[] => {
  if (message.authorKind === "system") return [];
  const from = message.authorKind === "human" ? HUMAN_ID : message.authorId.toLowerCase();
  const seated = seatedIds.map((id) => id.toLowerCase());
  if (from !== HUMAN_ID && !seated.includes(from)) return [];
  const everyone = message.mentions.some((mention) => mention === "all" || mention === "tous");
  return seated
    .filter((id) => id !== from && (everyone || message.mentions.includes(id)))
    .map((to) => ({ id: `${message.id}:${to}`, from, to }));
};

/** Agents cited in a draft, so that they can lean in before it is sent. */
export const citedAgents = (draft: string, agentIds: string[]) => {
  const cited = new Set([...draft.matchAll(/(?:^|\s)@([\p{L}\p{N}_-]+)/gu)].map((match) => match[1].toLowerCase()));
  return cited.has("all") || cited.has("tous") ? agentIds : agentIds.filter((id) => cited.has(id.toLowerCase()));
};
