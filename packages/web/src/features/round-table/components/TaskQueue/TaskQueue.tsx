import { useState } from "react";
import type { Agent, ConsiliumTask } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { Select } from "../../../../shared/components/Select/Select";
import { TaskItem } from "./TaskItem";
import { isOpenTask, isWaitingForUser } from "./taskState";
import "./TaskQueue.scss";

interface TaskQueueProps {
  tasks: ConsiliumTask[];
  agents: Agent[];
  allAgents: Agent[];
  onCreate: (input: { title: string; description: string; assignedAgentId?: string }) => Promise<void>;
  onInstruction: (taskId: string, body: string) => Promise<void>;
  onCancel: (taskId: string) => void | Promise<void>;
  onArchive: (taskId: string) => Promise<void>;
  onUnarchive: (taskId: string) => Promise<void>;
  onDelete: (taskId: string) => void | Promise<void>;
}

export function TaskQueue({ tasks, agents, allAgents, onCreate, onInstruction, onCancel, onArchive, onUnarchive, onDelete }: TaskQueueProps) {
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignedAgentId, setAssignedAgentId] = useState("");
  const openTasks = tasks.filter(isOpenTask).sort((left, right) => Number(isWaitingForUser(right)) - Number(isWaitingForUser(left)));
  const pastSections = [
    { key: "completed" as const, tasks: tasks.filter((task) => !task.archivedAt && !isOpenTask(task)) },
    { key: "archived" as const, tasks: tasks.filter((task) => Boolean(task.archivedAt)) },
  ].filter((section) => section.tasks.length > 0);
  const renderTasks = (sectionTasks: ConsiliumTask[]) => <div className="task-queue__list">
    {sectionTasks.map((task) => <TaskItem key={task.id} task={task} agentName={allAgents.find((agent) => agent.id.toLowerCase() === task.assignedAgentId?.toLowerCase())?.name || task.assignedAgentId} onInstruction={onInstruction} onCancel={onCancel} onArchive={onArchive} onUnarchive={onUnarchive} onDelete={onDelete} />)}
  </div>;

  return <section className="task-queue">
    {openTasks.length > 0 && renderTasks(openTasks)}
    {!openTasks.length && !creating && <p className="task-queue__empty">{t("taskQueue.empty")}</p>}
    {creating ? <form className="task-queue__form" onSubmit={(event) => {
      event.preventDefault();
      if (!title.trim()) return;
      void onCreate({ title: title.trim(), description: description.trim(), assignedAgentId: assignedAgentId || undefined })
        .then(() => { setTitle(""); setDescription(""); setAssignedAgentId(""); setCreating(false); });
    }}>
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("taskQueue.form.title")} aria-label={t("taskQueue.form.title")} autoFocus />
      <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t("taskQueue.form.description")} aria-label={t("taskQueue.form.description")} />
      <Select value={assignedAgentId} onChange={setAssignedAgentId} label={t("taskQueue.form.assignee")} options={[{ value: "", label: t("taskQueue.form.unassigned") }, ...agents.map((agent) => ({ value: agent.id, label: agent.name }))]} />
      <div className="task-queue__form-actions">
        <button type="button" onClick={() => setCreating(false)}>{t("common.cancel")}</button>
        <button type="submit" disabled={!title.trim()}>{t("taskQueue.form.submit")}</button>
      </div>
    </form> : <button className="task-queue__create" type="button" onClick={() => setCreating(true)}><Icon name="add" />{t("taskQueue.create")}</button>}
    {pastSections.length > 0 && <div className="task-queue__past">
      {pastSections.map((section) => <details key={section.key}>
        <summary>{t(`taskQueue.sections.${section.key}`)}<span>{section.tasks.length}</span><Icon name="expand_more" /></summary>
        {renderTasks(section.tasks)}
      </details>)}
    </div>}
  </section>;
}
