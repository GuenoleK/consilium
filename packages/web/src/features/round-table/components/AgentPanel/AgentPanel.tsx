import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Agent, ConsiliumTask, Topic } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { useSpinCycle } from "../../../../shared/hooks/useSpinCycle";
import { AgentToken, type TokenMood } from "../AgentToken/AgentToken";
import { conversationToolNames } from "../ConversationDialog/conversationTools";
import { TaskQueue } from "../TaskQueue/TaskQueue";
import { isOpenTask, isWaitingForUser } from "../TaskQueue/taskState";
import { ParticipantPicker } from "./ParticipantPicker/ParticipantPicker";
import "./AgentPanel.scss";

const entryMoods: Partial<Record<Agent["status"], TokenMood>> = { working: "thinking", away: "offline", offline: "offline" };
const connectedStatuses = new Set<Agent["status"]>(["online", "listening", "working"]);
/** A saved conversation that is open in its own tool cannot answer here. */
const isOpenElsewhere = ({ status, conversation }: Agent) => Boolean(conversation?.open) && status !== "offline" && status !== "working";
const isConnected = (agent: Agent) => connectedStatuses.has(agent.status) && !isOpenElsewhere(agent);

type PanelTab = "tasks" | "agents";
const panelTabs: PanelTab[] = ["tasks", "agents"];
type RoomSortMode = "alphabetical" | "chronological" | "custom";
interface RoomPreference { mode: RoomSortMode; customOrder: string[]; }
interface RoomRecord { topic: Topic; agents: Agent[]; }
interface RoomDragState { sourceId: string; targetId: string; placement: "before" | "after"; clientX: number; clientY: number; }
interface PendingRoomPress { roomId: string; pointerId: number; timer: number; startX: number; startY: number; startedOnSummary: boolean; }

const roomSortStorageKey = "consilium-room-sort";
const roomSortModes = new Set<RoomSortMode>(["alphabetical", "chronological", "custom"]);

const readRoomPreference = (): RoomPreference => {
  if (typeof window === "undefined") return { mode: "alphabetical", customOrder: [] };
  try {
    const stored = JSON.parse(window.localStorage.getItem(roomSortStorageKey) || "null") as Partial<RoomPreference> | null;
    return {
      mode: stored?.mode && roomSortModes.has(stored.mode) ? stored.mode : "alphabetical",
      customOrder: Array.isArray(stored?.customOrder) ? stored.customOrder.filter((id): id is string => typeof id === "string") : [],
    };
  } catch {
    return { mode: "alphabetical", customOrder: [] };
  }
};

const compareRoomTitles = (locale: string) => (left: RoomRecord, right: RoomRecord) =>
  left.topic.title.localeCompare(right.topic.title, locale, { sensitivity: "base" }) || left.topic.id.localeCompare(right.topic.id);

const sortRooms = (rooms: RoomRecord[], preference: RoomPreference, locale: string) => {
  const compareRoomTitle = compareRoomTitles(locale);
  const sorted = [...rooms];
  if (preference.mode === "chronological") return sorted.sort((left, right) => left.topic.createdAt.localeCompare(right.topic.createdAt) || compareRoomTitle(left, right));
  if (preference.mode === "custom") {
    const customIndexes = new Map(preference.customOrder.map((id, index) => [id, index]));
    return sorted.sort((left, right) => {
      const leftIndex = customIndexes.get(left.topic.id);
      const rightIndex = customIndexes.get(right.topic.id);
      if (leftIndex !== undefined && rightIndex !== undefined) return leftIndex - rightIndex;
      if (leftIndex !== undefined) return -1;
      if (rightIndex !== undefined) return 1;
      return compareRoomTitle(left, right);
    });
  }
  return sorted.sort(compareRoomTitle);
};

function AgentEntry({ agent, contextTopicId, onDisconnect, onDelete, onRemoveFromRoom }: {
  agent: Agent;
  contextTopicId?: string;
  onDisconnect: (id: string) => void;
  onDelete: (id: string) => void;
  onRemoveFromRoom?: () => void;
}) {
  const { t } = useTranslation();
  const statusLabel = agent.conversation && isOpenElsewhere(agent) ? t("tableStage.status.open", { tool: conversationToolNames[agent.conversation.tool] }) : t(`agentStatus.${agent.status}`);
  const isWorkingElsewhere = agent.status === "working" && agent.activeTopicId && agent.activeTopicId !== contextTopicId;
  return <div className={`agent-panel__agent agent-panel__agent--${agent.status}`}>
    <span className="agent-panel__avatar"><AgentToken id={agent.id} name={agent.name} mood={isOpenElsewhere(agent) ? "offline" : entryMoods[agent.status]} /></span>
    <div>
      <strong>{agent.name}</strong>
      <small className="agent-panel__agent-meta">
        <span>{isWorkingElsewhere ? t("agentPanel.agents.busyElsewhere", { topic: agent.activeTopicTitle || t("agentPanel.agents.anotherConversation") }) : `${agent.model || t("common.unknownModel")} · ${statusLabel}`}</span>
      </small>
    </div>
    <span className="agent-panel__agent-actions">
      {onRemoveFromRoom && <button className="agent-panel__remove" type="button" onClick={onRemoveFromRoom} aria-label={t("agentPanel.agents.removeFromRoom", { name: agent.name })} title={t("agentPanel.agents.removeFromRoom", { name: agent.name })}><Icon name="person_remove" /></button>}
      {agent.status === "offline"
        ? <button className="agent-panel__delete" type="button" onClick={() => onDelete(agent.id)} aria-label={t("agentPanel.agents.delete", { name: agent.name })} title={t("agentPanel.agents.delete", { name: agent.name })}><Icon name="delete_forever" /></button>
        : <button className="agent-panel__disconnect" type="button" onClick={() => onDisconnect(agent.id)} aria-label={t("agentPanel.agents.disconnect", { name: agent.name })} title={t("agentPanel.agents.disconnect", { name: agent.name })}><Icon name="link_off" /></button>}
    </span>
  </div>;
}

interface AgentPanelProps {
  agents: Agent[];
  topics: Topic[];
  activeTopicId?: string;
  tasks: ConsiliumTask[];
  onDisconnect: (id: string) => void;
  onDeleteAgent: (id: string) => void;
  onAddParticipant: (topicId: string, agentId: string) => Promise<void>;
  onRemoveParticipant: (topicId: string, agentId: string) => Promise<void>;
  onRefreshAgents: () => Promise<void>;
  onCreateTask: (input: { title: string; description: string; assignedAgentId?: string }) => Promise<void>;
  onTaskInstruction: (taskId: string, body: string) => Promise<void>;
  onCancelTask: (taskId: string) => void | Promise<void>;
  onArchiveTask: (taskId: string) => Promise<void>;
  onUnarchiveTask: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => void | Promise<void>;
  /** The round table, or its narrow version when the panel is collapsed. */
  table?: ReactNode;
  decisions?: ReactNode;
  collapsed: boolean;
  /** The panel is wide enough for the tasks to stand beside the table. */
  beside: boolean;
  onToggle: () => void;
  onMobileClose?: () => void;
}

export function AgentPanel({ agents, topics, activeTopicId, tasks, onDisconnect, onDeleteAgent, onAddParticipant, onRemoveParticipant, onRefreshAgents, onCreateTask, onTaskInstruction, onCancelTask, onArchiveTask, onUnarchiveTask, onDeleteTask, table, decisions, collapsed, beside, onToggle, onMobileClose }: AgentPanelProps) {
  const { t, locale } = useTranslation();
  const { spinning: refreshing, runSpinCycle } = useSpinCycle();
  const [tab, setTab] = useState<PanelTab>("tasks");
  const [expandedRoomIds, setExpandedRoomIds] = useState<Set<string>>(() => activeTopicId ? new Set([activeTopicId]) : new Set());
  const [roomPreference, setRoomPreference] = useState<RoomPreference>(readRoomPreference);
  const [roomSortMenuOpen, setRoomSortMenuOpen] = useState(false);
  const [roomDrag, setRoomDrag] = useState<RoomDragState>();
  const roomSortMenuRef = useRef<HTMLDivElement>(null);
  const pendingRoomPressRef = useRef<PendingRoomPress | undefined>(undefined);
  const roomDragRef = useRef<RoomDragState | undefined>(undefined);
  const suppressRoomClickRef = useRef(false);
  const topicAgentIds = new Set(topics.flatMap((topic) => topic.participantIds.map((participantId) => participantId.toLowerCase())));
  const freeAgents = agents.filter((agent) => !topicAgentIds.has(agent.id.toLowerCase()));
  const roomRecords = topics.map((topic) => ({
    topic,
    agents: agents.filter((agent) => topic.participantIds.some((participantId) => participantId.toLowerCase() === agent.id.toLowerCase())),
  }));
  const sortedRooms = sortRooms(roomRecords, roomPreference, locale);
  // The topic on screen comes first, unless the user has chosen an order by hand.
  const rooms = roomPreference.mode === "custom" ? sortedRooms : sortedRooms.sort((left, right) => Number(right.topic.id === activeTopicId) - Number(left.topic.id === activeTopicId));
  const activeRoom = rooms.find((room) => room.topic.id === activeTopicId);
  const connectedActiveRoomAgents = activeRoom?.agents.filter(isConnected) || [];
  const connectedAgents = agents.filter(isConnected);
  const tabCounts: Record<PanelTab, number> = { tasks: tasks.filter(isOpenTask).length, agents: agents.length };
  const waitingForUser = tasks.some(isWaitingForUser);
  const participantCount = connectedActiveRoomAgents.length + 1;

  useEffect(() => {
    try { window.localStorage.setItem(roomSortStorageKey, JSON.stringify(roomPreference)); } catch { /* Preferences remain in memory when storage is unavailable. */ }
  }, [roomPreference]);

  useEffect(() => {
    if (!activeTopicId) return;
    setExpandedRoomIds((current) => current.size === 1 && current.has(activeTopicId) ? current : new Set([activeTopicId]));
  }, [activeTopicId]);

  useEffect(() => {
    if (!roomSortMenuOpen) return;
    const closeOnOutsidePointer = (event: globalThis.PointerEvent) => {
      if (roomSortMenuRef.current && !roomSortMenuRef.current.contains(event.target as Node)) setRoomSortMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRoomSortMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [roomSortMenuOpen]);

  const selectRoomSortMode = (mode: RoomSortMode) => {
    setRoomPreference((current) => ({
      mode,
      customOrder: mode === "custom" && !current.customOrder.length ? rooms.map(({ topic }) => topic.id) : current.customOrder,
    }));
    setRoomSortMenuOpen(false);
  };

  const clearPendingRoomPress = () => {
    const pending = pendingRoomPressRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingRoomPressRef.current = undefined;
  };

  const finishRoomDrag = () => {
    clearPendingRoomPress();
    roomDragRef.current = undefined;
    setRoomDrag(undefined);
  };

  const beginRoomDrag = (pending: PendingRoomPress, clientX: number, clientY: number) => {
    clearPendingRoomPress();
    suppressRoomClickRef.current = pending.startedOnSummary;
    const nextDrag = { sourceId: pending.roomId, targetId: pending.roomId, placement: "before" as const, clientX, clientY };
    roomDragRef.current = nextDrag;
    setRoomDrag(nextDrag);
  };

  const startRoomPress = (event: ReactPointerEvent<HTMLElement>, roomId: string) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button, select, input, textarea, a, [role='menu']")) return;
    clearPendingRoomPress();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional on older browsers. */ }
    const timer = window.setTimeout(() => {
      const pending = pendingRoomPressRef.current;
      if (!pending || pending.pointerId !== event.pointerId) return;
      beginRoomDrag(pending, pending.startX, pending.startY);
    }, 360);
    pendingRoomPressRef.current = { roomId, pointerId: event.pointerId, timer, startX: event.clientX, startY: event.clientY, startedOnSummary: Boolean((event.target as HTMLElement).closest("summary")) };
  };

  const updateRoomDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pending = pendingRoomPressRef.current;
    if (pending) {
      const moved = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY);
      if (moved <= 8 || event.pointerType !== "mouse") {
        if (moved > 8) clearPendingRoomPress();
        return;
      }
      beginRoomDrag(pending, event.clientX, event.clientY);
    }
    const currentDrag = roomDragRef.current;
    if (!currentDrag) return;
    event.preventDefault();
    const roomElement = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-room-id]");
    const targetId = roomElement?.dataset.roomId;
    if (!targetId) {
      const nextDrag = { ...currentDrag, clientX: event.clientX, clientY: event.clientY };
      roomDragRef.current = nextDrag;
      setRoomDrag(nextDrag);
      return;
    }
    const bounds = roomElement.getBoundingClientRect();
    const placement: RoomDragState["placement"] = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
    const nextDrag = currentDrag.targetId === targetId && currentDrag.placement === placement
      ? { ...currentDrag, clientX: event.clientX, clientY: event.clientY }
      : { ...currentDrag, targetId, placement, clientX: event.clientX, clientY: event.clientY };
    roomDragRef.current = nextDrag;
    setRoomDrag(nextDrag);
  };

  const dropRoom = (event: ReactPointerEvent<HTMLDivElement>) => {
    const currentDrag = roomDragRef.current;
    if (currentDrag) event.preventDefault();
    clearPendingRoomPress();
    if (!currentDrag || currentDrag.sourceId === currentDrag.targetId) {
      finishRoomDrag();
      return;
    }
    const nextRoomIds = rooms.map(({ topic }) => topic.id);
    const sourceIndex = nextRoomIds.indexOf(currentDrag.sourceId);
    const targetIndex = nextRoomIds.indexOf(currentDrag.targetId);
    if (sourceIndex < 0 || targetIndex < 0) { finishRoomDrag(); return; }
    nextRoomIds.splice(sourceIndex, 1);
    const insertIndex = currentDrag.placement === "before" ? nextRoomIds.indexOf(currentDrag.targetId) : nextRoomIds.indexOf(currentDrag.targetId) + 1;
    nextRoomIds.splice(insertIndex, 0, currentDrag.sourceId);
    setRoomPreference({ mode: "custom", customOrder: nextRoomIds });
    finishRoomDrag();
  };

  const handleRoomToggle = (event: ReactMouseEvent<HTMLElement>, roomId: string) => {
    event.preventDefault();
    event.stopPropagation();
    if (suppressRoomClickRef.current) {
      suppressRoomClickRef.current = false;
      return;
    }
    setExpandedRoomIds((current) => {
      const next = new Set(current);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });
  };

  const draggedRoom = roomDrag ? rooms.find(({ topic }) => topic.id === roomDrag.sourceId) : undefined;

  const toggleLabel = t(collapsed ? "roundTable.header.showParticipants" : "roundTable.header.collapseParticipants");

  return <aside className={`agent-panel${collapsed ? " agent-panel--rail" : ""}${beside ? " agent-panel--beside" : ""}`} aria-label={t("agentPanel.header.eyebrow")}>
    <div className="agent-panel__header">
      <button className={refreshing ? "agent-panel__refresh agent-panel__refresh--loading" : "agent-panel__refresh"} type="button" disabled={refreshing} onClick={() => void runSpinCycle(onRefreshAgents)} aria-label={t("agentPanel.header.refresh")} title={t("agentPanel.header.refresh")}><Icon name="refresh" /></button>
      <strong className="agent-panel__count">{t("agentPanel.header.participants", { count: participantCount })}</strong>
      <button className="agent-panel__toggle" type="button" onClick={onToggle} aria-expanded={!collapsed} aria-label={toggleLabel} title={toggleLabel}><Icon name={collapsed ? "left_panel_close" : "right_panel_close"} /></button>
      <button className="agent-panel__mobile-close" type="button" onClick={onMobileClose} aria-label={t("agentPanel.header.closeParticipants")}><Icon name="close" /></button>
    </div>
    {table}
    {!collapsed && <div className="agent-panel__details">
      {decisions}
      <div className={`agent-panel__tabs agent-panel__tabs--${tab}`} role="tablist" aria-label={t("agentPanel.tabs.label")} onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const next = panelTabs[(panelTabs.indexOf(tab) + 1) % panelTabs.length];
        setTab(next);
        document.getElementById(`agent-panel-tab-${next}`)?.focus();
      }}>
        {panelTabs.map((name) => <button key={name} id={`agent-panel-tab-${name}`} type="button" role="tab" aria-selected={tab === name} aria-controls={`agent-panel-${name}`} tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}>
          {t(`agentPanel.tabs.${name}`)}
          {tabCounts[name] > 0 && <span className={name === "tasks" && waitingForUser ? "agent-panel__tab-count agent-panel__tab-count--waiting" : "agent-panel__tab-count"}>{tabCounts[name]}</span>}
        </button>)}
      </div>
      <div id="agent-panel-tasks" role="tabpanel" aria-labelledby="agent-panel-tab-tasks" hidden={tab !== "tasks"}>
        <TaskQueue
          tasks={tasks}
          agents={connectedAgents}
          allAgents={agents}
          onCreate={onCreateTask}
          onInstruction={onTaskInstruction}
          onCancel={onCancelTask}
          onArchive={onArchiveTask}
          onUnarchive={onUnarchiveTask}
          onDelete={onDeleteTask}
        />
      </div>
      <div id="agent-panel-agents" role="tabpanel" aria-labelledby="agent-panel-tab-agents" hidden={tab !== "agents"}>
        <div className="agent-panel__rooms-heading">
          <h3 className="agent-panel__label">{t("agentPanel.rooms.label")}</h3>
          <div ref={roomSortMenuRef} className="agent-panel__room-sort">
            <button className="agent-panel__room-sort-trigger" type="button" aria-label={t("agentPanel.sort.label")} aria-haspopup="menu" aria-expanded={roomSortMenuOpen} onClick={() => setRoomSortMenuOpen((open) => !open)}><Icon name="more_horiz" /></button>
            {roomSortMenuOpen && <div className="agent-panel__room-sort-menu" role="menu" aria-label={t("agentPanel.sort.label")}>
              <strong>{t("agentPanel.sort.label")}</strong>
              <span className="agent-panel__room-sort-heading">{t("agentPanel.sort.heading")}</span>
              {(["alphabetical", "chronological", "custom"] as const).map((mode) => <button
                key={mode}
                className={`agent-panel__room-sort-option${roomPreference.mode === mode ? " agent-panel__room-sort-option--selected" : ""}`}
                type="button"
                role="menuitemradio"
                aria-checked={roomPreference.mode === mode}
                onClick={() => selectRoomSortMode(mode)}
              ><span>{roomPreference.mode === mode && <Icon name="check" />}</span>{t(`agentPanel.sort.${mode}`)}</button>)}
            </div>}
          </div>
        </div>
        <div className={`agent-panel__rooms${roomDrag ? " agent-panel__rooms--dragging" : ""}`} onPointerMove={updateRoomDrag} onPointerUp={dropRoom} onPointerCancel={finishRoomDrag}>
          {rooms.map(({ topic, agents: roomAgents }) => <details
            className={`agent-panel__room${topic.id === activeTopicId ? " agent-panel__room--active" : ""}${roomDrag?.targetId === topic.id && roomDrag.sourceId !== topic.id ? ` agent-panel__room--drop-target agent-panel__room--drop-${roomDrag.placement}` : ""}`}
            key={topic.id}
            data-room-id={topic.id}
            open={expandedRoomIds.has(topic.id)}
          >
            <summary onClick={(event) => handleRoomToggle(event, topic.id)} onPointerDown={(event) => startRoomPress(event, topic.id)}>
              <Icon name="expand_more" />
              <span className="agent-panel__room-title" title={topic.title}>{topic.title}</span>
              {roomAgents.length > 0 && <span className="agent-panel__room-faces" role="img" aria-label={t("agentPanel.rooms.agentCount", { count: roomAgents.length })}>
                {roomAgents.slice(0, 3).map((agent) => <AgentToken key={agent.id} id={agent.id} name={agent.name} mood={isOpenElsewhere(agent) ? "offline" : entryMoods[agent.status]} />)}
                {roomAgents.length > 3 && <b>+{roomAgents.length - 3}</b>}
              </span>}
              <span onClick={(event) => event.stopPropagation()}><ParticipantPicker agents={agents} participantIds={topic.participantIds} onAdd={(agentId) => onAddParticipant(topic.id, agentId)} /></span>
            </summary>
            <div className="agent-panel__agents" onPointerDown={(event) => startRoomPress(event, topic.id)}>
              {roomAgents.map((agent) => <AgentEntry key={agent.id} agent={agent} contextTopicId={topic.id} onDisconnect={onDisconnect} onDelete={onDeleteAgent} onRemoveFromRoom={() => void onRemoveParticipant(topic.id, agent.id)} />)}
              {!roomAgents.length && <p className="agent-panel__empty">{t("agentPanel.rooms.emptyRoom")}</p>}
            </div>
          </details>)}
          {!rooms.length && <p className="agent-panel__empty">{t("agentPanel.rooms.empty")}</p>}
        </div>
        {freeAgents.length > 0 && <>
          <h3 className="agent-panel__label">{t("agentPanel.free.label")}</h3>
          <div className="agent-panel__agents">
            {freeAgents.map((agent) => <AgentEntry key={agent.id} agent={agent} contextTopicId={undefined} onDisconnect={onDisconnect} onDelete={onDeleteAgent} />)}
          </div>
        </>}
        {draggedRoom && roomDrag && <div className="agent-panel__room-drag-preview" style={{ left: roomDrag.clientX + 14, top: roomDrag.clientY + 14 }} aria-hidden="true">
          <Icon name="forum" />
          <strong>{draggedRoom.topic.title}</strong>
        </div>}
      </div>
    </div>}
  </aside>;
}
