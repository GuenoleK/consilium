import { useCallback, useEffect, useRef, useState } from "react";
import type { Agent } from "@consilium/core";

export interface ThinkingAgent { agent: Agent; since: number; }

const LINGER_MS = 700;
const QUIET_MS = 2_500;

/**
 * Agents shown as thinking at the end of the thread. A row stays a moment after the status changes,
 * so that the answer can take its exact place, then `answer` removes it in the same frame.
 */
export function useThinkingAgents(typingAgents: Agent[], topicId?: string) {
  const [thinking, setThinking] = useState<ThinkingAgent[]>([]);
  const [quietIds, setQuietIds] = useState<string[]>([]);
  const topicRef = useRef(topicId);
  const quietTimersRef = useRef<number[]>([]);

  useEffect(() => () => quietTimersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  useEffect(() => {
    const ids = new Set(typingAgents.map((agent) => agent.id));
    const changedTopic = topicRef.current !== topicId;
    topicRef.current = topicId;
    setThinking((current) => {
      const kept = changedTopic ? [] : current;
      return [
        ...kept.map((entry) => ({ ...entry, agent: typingAgents.find((agent) => agent.id === entry.agent.id) || entry.agent })),
        ...typingAgents.filter((agent) => !kept.some((entry) => entry.agent.id === agent.id)).map((agent) => ({ agent, since: Date.now() })),
      ];
    });
    const timer = window.setTimeout(() => setThinking((current) => current.some((entry) => !ids.has(entry.agent.id)) ? current.filter((entry) => ids.has(entry.agent.id)) : current), LINGER_MS);
    return () => window.clearTimeout(timer);
  }, [topicId, typingAgents]);

  const answer = useCallback((agentIds: string[]) => {
    setQuietIds((current) => [...current, ...agentIds]);
    quietTimersRef.current.push(window.setTimeout(() => setQuietIds((current) => current.filter((id) => !agentIds.includes(id))), QUIET_MS));
  }, []);

  return { thinking: thinking.filter(({ agent }) => !quietIds.includes(agent.id)), answer };
}
