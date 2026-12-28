import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Agent, AuthorizationRequest, ConsiliumTask, Message } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import type { TableSize } from "../../panelLayout";
import { AgentToken, type TokenMood } from "../AgentToken/AgentToken";
import { HUMAN_ID } from "../AgentToken/agentIdentity";
import { conversationToolNames } from "../ConversationDialog/conversationTools";
import { effortName } from "../NewAgentDialog/efforts";
import { EffortMenu } from "./EffortMenu";
import { ExchangeTrail } from "./ExchangeTrail";
import { InviteMenu } from "./InviteMenu";
import { seatLabel, tableGeometry, textScale, type SeatPlace, type StageLayout } from "./tableGeometry";
import { agentMood, centerTask } from "./tableMoods";
import { useRecentlyDone } from "./useRecentlyDone";
import { useSeatedAgents, type SeatedAgent } from "./useSeatedAgents";
import { useTableExchanges } from "./useTableExchanges";
import "./TableStage.scss";

const CHAIR_ID = "chair";
const MENU_WIDTH = 224;
const COMPACT_SEATS = 8;
/** On a phone the table goes on under the rounded corners of the conversation. */
const SHEET_CORNER = 20;
const stageWidths = { round: 384, rail: 96 };

interface TableStageProps {
  layout: StageLayout;
  /** Size of the round table, when its panel can be resized. */
  size?: TableSize;
  topicId?: string;
  /** Agents taking part in the topic. */
  agents: Agent[];
  allAgents: Agent[];
  messages: Message[];
  tasks: ConsiliumTask[];
  authorizations: AuthorizationRequest[];
  citedIds: string[];
  ready: boolean;
  unreachable: boolean;
  onMention: (agentId: string) => void;
  onInvite: (topicId: string, agentId: string) => Promise<void>;
  onNewAgent: () => void;
  onCallConversation: () => void;
  onRemove: (topicId: string, agentId: string) => void;
  onDisconnect: (agentId: string) => void;
  onDelete: (agentId: string) => void;
}

/** The round table: who is seated, what each one is doing, and what they pass to each other. */
export function TableStage({ layout, size, topicId, agents, allAgents, messages, tasks, authorizations, citedIds, ready, unreachable, onMention, onInvite, onNewAgent, onCallConversation, onRemove, onDisconnect, onDelete }: TableStageProps) {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement>(null);
  const [arcWidth, setArcWidth] = useState(360);
  const [openMenu, setOpenMenu] = useState<string>();
  const [choosingEffort, setChoosingEffort] = useState(false);
  const seated = useSeatedAgents(agents);
  const seatedIds = useMemo(() => agents.map((agent) => agent.id), [agents]);
  const { exchanges, speaking, received, land, finish } = useTableExchanges(messages, seatedIds, ready);
  const done = useRecentlyDone(tasks);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || layout !== "arc") return;
    const measure = () => setArcWidth(stage.clientWidth || 360);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [layout]);

  useEffect(() => setOpenMenu(undefined), [layout]);
  useEffect(() => setChoosingEffort(false), [openMenu]);
  useEffect(() => {
    if (!openMenu) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element).closest?.(".table-stage__menu, .table-stage [aria-haspopup]")) setOpenMenu(undefined);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [openMenu]);

  // The invitation chair is a seat like any other, except on the narrow layouts where room is scarce.
  const seatIds = [HUMAN_ID, ...seated.map(({ agent }) => agent.id), CHAIR_ID];
  const geometry = tableGeometry(layout, seatIds.length, layout === "arc" ? arcWidth : layout === "round" && size ? size.width : stageWidths[layout], size?.scale);
  const { width, height, center, felt, scale } = geometry;
  const places = new Map(seatIds.map((id, index) => [id.toLowerCase(), geometry.seats[index]]));
  const compact = layout !== "rail" && seatIds.length > COMPACT_SEATS * scale;
  const rim = felt + 9;
  const railTop = 8;
  const table = layout === "rail"
    ? { x: center.x - rim, y: railTop, width: rim * 2, height: height - railTop * 2 }
    : { x: center.x - rim, y: center.y - rim, width: rim * 2, height: rim * 2 };

  const task = centerTask(tasks);
  const failed = task?.status === "failed";
  const taskAgent = task?.assignedAgentId ? allAgents.find((agent) => agent.id.toLowerCase() === task.assignedAgentId!.toLowerCase()) : undefined;
  const guests = allAgents.filter((agent) => !seatedIds.includes(agent.id));

  const moodOf = (agent: Agent): TokenMood => {
    const id = agent.id.toLowerCase();
    if (unreachable) return "offline";
    if (done.includes(id)) return "done";
    const mood = agentMood(agent, topicId, tasks, authorizations);
    return mood === "idle" && received.includes(id) ? "received" : mood;
  };

  const seatStyle = (place: SeatPlace) => ({
    transform: `translate(${place.x}px, ${place.y}px)`,
    "--out-x": place.outX,
    "--out-y": place.outY,
  }) as CSSProperties;

  const labelStyle = (place: SeatPlace) => {
    if (layout !== "round") return undefined;
    const { left, width: labelWidth, lines } = seatLabel(geometry, place, (compact ? 72 : 110) * scale);
    return { left, width: labelWidth, "--label-lines": lines } as CSSProperties;
  };

  const toggleMenu = (id: string) => setOpenMenu((current) => current === id ? undefined : id);
  const act = (action: () => void) => () => { setOpenMenu(undefined); action(); };

  const renderSeat = ({ agent, phase }: SeatedAgent) => {
    const place = places.get(agent.id.toLowerCase())!;
    const mood = moodOf(agent);
    const busyElsewhere = agent.status === "working" && Boolean(agent.activeTopicId) && agent.activeTopicId !== topicId;
    const openIn = !unreachable && mood === "offline" && agent.status !== "offline" && agent.conversation?.open ? conversationToolNames[agent.conversation.tool] : undefined;
    const status = openIn ? t("tableStage.status.open", { tool: openIn }) : t(mood === "idle" && busyElsewhere ? "tableStage.status.elsewhere" : `tableStage.status.${mood}`);
    const lean = layout !== "rail" && citedIds.includes(agent.id);
    return <div key={agent.id} className={`table-stage__seat table-stage__seat--${phase}${lean ? " table-stage__seat--cited" : ""}${place.outY < -.35 ? " table-stage__seat--top" : ""}`} style={seatStyle(place)}>
      <div className="table-stage__person">
        <button type="button" className="table-stage__token" onClick={() => toggleMenu(agent.id)} disabled={phase === "leaving"} aria-haspopup="menu" aria-expanded={openMenu === agent.id} aria-label={t("tableStage.seat", { name: agent.name, status })} title={t("tableStage.seat", { name: agent.name, status })}>
          <AgentToken id={agent.id} name={agent.name} mood={mood} />
        </button>
        {speaking === agent.id.toLowerCase() && <SpeechBubble />}
        <span className="table-stage__label" style={labelStyle(place)} aria-hidden="true"><strong>{agent.name}</strong><small>{status}</small></span>
      </div>
    </div>;
  };

  const menuPlace = openMenu ? places.get(openMenu.toLowerCase()) : undefined;
  const menuAgent = seated.find(({ agent }) => agent.id === openMenu)?.agent;
  const stageBounds = menuPlace && layout === "rail" ? stageRef.current?.getBoundingClientRect() : undefined;
  // The narrow panel scrolls: its menu is placed on the window so that it is not cut.
  const menuStyle: CSSProperties | undefined = menuPlace && (stageBounds
    ? { position: "fixed", right: window.innerWidth - stageBounds.left - 4, top: Math.max(8, Math.min(window.innerHeight - 300, stageBounds.top + menuPlace.y - 24)) }
    : { left: Math.min(width - MENU_WIDTH - 8, Math.max(8, menuPlace.x - MENU_WIDTH / 2)), top: menuPlace.y + 32 * scale });

  return <div ref={stageRef} className={`table-stage table-stage--${layout}${compact ? " table-stage--compact" : ""}${unreachable ? " table-stage--unreachable" : ""}${openMenu ? " table-stage--menu-open" : ""}`} style={{ width: layout === "arc" ? undefined : width, height, "--scale": scale, "--text-scale": textScale(scale) } as CSSProperties} role="group" aria-label={t("tableStage.label")}>
    <svg className="table-stage__table" width="100%" height={layout === "arc" ? height + SHEET_CORNER : height} aria-hidden="true">
      <rect className="table-stage__rim" style={{ ...table, rx: rim }} />
      <rect className="table-stage__felt" style={{ x: table.x + 9, y: table.y + 9, width: table.width - 18, height: table.height - 18, rx: felt }} />
      {layout === "round" && task && <circle className={`table-stage__gauge${failed ? " table-stage__gauge--failed" : ""}`} cx={center.x} cy={center.y} r={felt + 4.5} pathLength="100" strokeDasharray={`${Math.max(.01, task.progress)} 200`} transform={`rotate(-90 ${center.x} ${center.y})`} opacity={task.progress > 0 ? 1 : 0} />}
    </svg>
    {layout !== "rail" && <div className="table-stage__center" style={layout === "round" ? { left: center.x - 74 * scale, top: center.y - 74 * scale } : undefined}>
      {unreachable
        ? <strong>{t("tableStage.center.unreachable")}</strong>
        : task
          ? <>
            <strong>{task.title}</strong>
            <span>{failed
              ? t("tableStage.center.failed")
              : task.status === "pending" || !taskAgent
                ? t(`taskStatus.${task.status}`)
                : t("tableStage.center.progress", { name: taskAgent.name, progress: task.progress })}</span>
          </>
          : <span>{t(agents.length ? "tableStage.center.idle" : "tableStage.center.empty")}</span>}
    </div>}
    <div className="table-stage__seat" style={seatStyle(places.get(HUMAN_ID)!)}>
      <div className="table-stage__person">
        <span className="table-stage__token" role="img" aria-label={t("common.you")}><AgentToken id={HUMAN_ID} name={t("common.you")} /></span>
        {speaking === HUMAN_ID && <SpeechBubble />}
        <span className="table-stage__label" aria-hidden="true"><strong>{t("common.you")}</strong></span>
      </div>
    </div>
    {seated.map(renderSeat)}
    {topicId && <div className="table-stage__seat table-stage__seat--chair" style={seatStyle(places.get(CHAIR_ID)!)}>
      <button type="button" className="table-stage__chair" onClick={() => toggleMenu(CHAIR_ID)} disabled={unreachable} aria-haspopup="menu" aria-expanded={openMenu === CHAIR_ID} aria-label={t("tableStage.invite.label")} title={t("tableStage.invite.label")}><Icon name="add" /></button>
    </div>}
    <svg className="table-stage__trails" width="100%" height={height} aria-hidden="true">
      {exchanges.map((exchange) => <ExchangeTrail key={exchange.id} exchange={exchange} geometry={geometry} from={places.get(exchange.from)} to={places.get(exchange.to)} onLand={land} onFinish={finish} />)}
    </svg>
    {topicId && menuStyle && (openMenu === CHAIR_ID || menuAgent) && <div className="table-stage__menu" role="menu" aria-label={menuAgent?.name || t("tableStage.invite.label")} style={menuStyle}>
      {menuAgent?.conversation && choosingEffort
        ? <EffortMenu agentId={menuAgent.id} conversation={menuAgent.conversation} onClose={() => setOpenMenu(undefined)} />
        : menuAgent
        ? <>
          <button type="button" role="menuitem" onClick={act(() => onMention(menuAgent.id))}><Icon name="alternate_email" />{t("tableStage.menu.talk")}</button>
          {menuAgent.conversation && <button type="button" role="menuitem" onClick={() => setChoosingEffort(true)}><Icon name="neurology" />{menuAgent.conversation.effort ? t("tableStage.menu.effort", { level: effortName(menuAgent.conversation.effort, t) }) : t("reasoning.label")}</button>}
          <button type="button" role="menuitem" onClick={act(() => onRemove(topicId, menuAgent.id))}><Icon name="person_remove" />{t("tableStage.menu.remove")}</button>
          {menuAgent.status === "offline"
            ? <button type="button" role="menuitem" onClick={act(() => onDelete(menuAgent.id))}><Icon name="delete" />{t("tableStage.menu.delete")}</button>
            : <button type="button" role="menuitem" onClick={act(() => onDisconnect(menuAgent.id))}><Icon name="link_off" />{t("tableStage.menu.disconnect")}</button>}
        </>
        : <InviteMenu guests={guests} onInvite={(agentId) => onInvite(topicId, agentId)} onNewAgent={act(onNewAgent)} onCallConversation={act(onCallConversation)} onClose={() => setOpenMenu(undefined)} />}
    </div>}
  </div>;
}

function SpeechBubble() {
  return <svg className="table-stage__bubble" viewBox="-24 -14 48 34" aria-hidden="true">
    <path d="M-13 -12H13A9 9 0 0 1 22 -3V3A9 9 0 0 1 13 12H-11L-20 17L-19 9A9 9 0 0 1 -22 3V-3A9 9 0 0 1 -13 -12Z" />
    <circle cx="-7.5" r="2.3" /><circle r="2.3" /><circle cx="7.5" r="2.3" />
  </svg>;
}
