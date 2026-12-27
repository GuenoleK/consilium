import { useState } from "react";
import type { ConsiliumTask } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { isOpenTask, isWaitingForUser } from "./taskState";

interface TaskItemProps {
  task: ConsiliumTask;
  agentName?: string;
  onInstruction: (taskId: string, body: string) => Promise<void>;
  onCancel: (taskId: string) => void | Promise<void>;
  onArchive: (taskId: string) => Promise<void>;
  onUnarchive: (taskId: string) => Promise<void>;
  onDelete: (taskId: string) => void | Promise<void>;
}

export function TaskItem({ task, agentName, onInstruction, onCancel, onArchive, onUnarchive, onDelete }: TaskItemProps) {
  const { t } = useTranslation();
  const [instructionOpen, setInstructionOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const terminal = ["completed", "failed", "cancelled"].includes(task.status);
  const archived = Boolean(task.archivedAt);
  const open = isOpenTask(task);

  const tools = <span className="task-item__tools">
    {archived
      ? <button type="button" onClick={() => void onUnarchive(task.id)} aria-label={t("taskItem.actions.unarchive")} title={t("taskItem.actions.unarchive")}><Icon name="unarchive" /></button>
      : <button type="button" onClick={() => void onArchive(task.id)} aria-label={t("taskItem.actions.archive")} title={t("taskItem.actions.archive")}><Icon name="archive" /></button>}
    <button type="button" onClick={() => void onDelete(task.id)} aria-label={t("taskItem.actions.delete")} title={t("taskItem.actions.delete")}><Icon name="delete" /></button>
  </span>;

  return <article className={`task-item task-item--${task.status}${archived ? " task-item--archived" : ""}`}>
    <header className="task-item__header">
      <svg className="task-item__ring" viewBox="0 0 34 34" aria-hidden="true">
        <circle cx="17" cy="17" r="13" />
        {(task.progress > 0 || task.status === "completed") && <circle className="task-item__ring-value" cx="17" cy="17" r="13" pathLength="100" strokeDasharray={`${task.status === "completed" ? 100 : task.progress} 200`} transform="rotate(-90 17 17)" />}
      </svg>
      <div>
        <h3 className="task-item__title">{task.title}</h3>
        {isWaitingForUser(task)
          ? <span className="task-item__status task-item__status--waiting">{agentName}<b>{t(`taskStatus.${task.status}`)}</b></span>
          : <span className="task-item__status">{agentName ? t("taskItem.status", { name: agentName, status: t(`taskStatus.${task.status}`) }) : t(`taskStatus.${task.status}`)}{!terminal && task.progress > 0 && ` (${task.progress} %)`}</span>}
      </div>
      {!open && tools}
    </header>
    {task.description && <p className="task-item__description">{task.description}</p>}
    {task.result && <p className="task-item__result"><Icon name="task_alt" />{task.result}</p>}
    {task.error && <p className="task-item__error"><Icon name="error" />{task.error}</p>}
    {task.instructions.length > 0 && <small className="task-item__instruction-count">{t("taskItem.instructions.count", { count: task.instructions.length })}</small>}
    {open && <div className="task-item__actions">
      <button type="button" aria-expanded={instructionOpen} onClick={() => setInstructionOpen((current) => !current)}><Icon name="add_comment" />{t("taskItem.actions.instruct")}</button>
      <button type="button" onClick={() => void onCancel(task.id)}><Icon name="stop_circle" />{t("taskItem.actions.stop")}</button>
      {tools}
    </div>}
    {instructionOpen && !archived && <form className="task-item__instruction-form" onSubmit={(event) => {
      event.preventDefault();
      if (!instruction.trim()) return;
      void onInstruction(task.id, instruction.trim()).then(() => { setInstruction(""); setInstructionOpen(false); });
    }}>
      <textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder={t("taskItem.instructions.placeholder")} autoFocus />
      <button disabled={!instruction.trim()}>{t("taskItem.instructions.send")}</button>
    </form>}
  </article>;
}
