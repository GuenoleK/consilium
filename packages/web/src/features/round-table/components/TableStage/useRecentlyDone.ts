import { useEffect, useRef, useState } from "react";
import type { ConsiliumTask } from "@consilium/core";

const DONE_MS = 2_400;

/** Agents whose task has just been completed, long enough for the dots to close into one. */
export function useRecentlyDone(tasks: ConsiliumTask[]) {
  const [done, setDone] = useState<string[]>([]);
  const statusesRef = useRef<Map<string, ConsiliumTask["status"]> | undefined>(undefined);
  const timersRef = useRef<number[]>([]);
  useEffect(() => () => timersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  useEffect(() => {
    const previous = statusesRef.current;
    statusesRef.current = new Map(tasks.map((task) => [task.id, task.status]));
    const finished = tasks.flatMap((task) => {
      const before = previous?.get(task.id);
      return task.status === "completed" && before && before !== "completed" && task.assignedAgentId ? [task.assignedAgentId.toLowerCase()] : [];
    });
    if (!finished.length) return;
    setDone((current) => [...current, ...finished]);
    timersRef.current.push(window.setTimeout(() => setDone((current) => current.filter((id) => !finished.includes(id))), DONE_MS));
  }, [tasks]);

  return done;
}
