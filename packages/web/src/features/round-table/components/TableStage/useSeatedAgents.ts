import { useEffect, useRef, useState } from "react";
import type { Agent } from "@consilium/core";
import { prefersReducedMotion } from "../../../../shared/hooks/useMotionPreference";

export interface SeatedAgent { agent: Agent; phase: "seated" | "arriving" | "leaving"; }

export const LEAVE_DURATION = 560;

/** Keeps an agent at its seat while it leaves, so that the others only close the circle afterwards. */
export function useSeatedAgents(agents: Agent[]): SeatedAgent[] {
  const [seated, setSeated] = useState<SeatedAgent[]>(() => agents.map((agent) => ({ agent, phase: "seated" })));
  const timersRef = useRef(new Map<string, number>());

  useEffect(() => () => timersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  useEffect(() => {
    const nextById = new Map(agents.map((agent) => [agent.id, agent]));
    const still = prefersReducedMotion();
    setSeated((current) => {
      const kept = current.flatMap<SeatedAgent>((seat) => {
        const next = nextById.get(seat.agent.id);
        if (next) return [{ agent: next, phase: seat.phase === "leaving" ? "seated" : seat.phase }];
        return still ? [] : [{ ...seat, phase: "leaving" }];
      });
      const keptIds = new Set(kept.map(({ agent }) => agent.id));
      return [...kept, ...agents.filter((agent) => !keptIds.has(agent.id)).map<SeatedAgent>((agent) => ({ agent, phase: "arriving" }))];
    });
  }, [agents]);

  useEffect(() => {
    const timers = timersRef.current;
    seated.forEach(({ agent, phase }) => {
      if (phase !== "leaving") {
        window.clearTimeout(timers.get(agent.id));
        timers.delete(agent.id);
      } else if (!timers.has(agent.id)) {
        timers.set(agent.id, window.setTimeout(() => {
          timers.delete(agent.id);
          setSeated((current) => current.filter((seat) => seat.agent.id !== agent.id || seat.phase !== "leaving"));
        }, LEAVE_DURATION));
      }
    });
  }, [seated]);

  return seated;
}
