import type { ConsiliumTask } from "@consilium/core";

const endedStatuses = new Set<ConsiliumTask["status"]>(["completed", "failed", "cancelled"]);

export const isOpenTask = (task: ConsiliumTask) => !task.archivedAt && !endedStatuses.has(task.status);
export const isWaitingForUser = (task: ConsiliumTask) => isOpenTask(task) && (task.status === "awaiting_approval" || task.status === "waiting_for_input");
