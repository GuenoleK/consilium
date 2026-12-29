import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Agent, Conversation, Message, Topic } from "@consilium/core";
import { api, HUMAN_MENTION } from "../../core/api";
import { useTranslation } from "../../i18n";
import { ConfirmDialog, type ConfirmOption } from "../../shared/components/ConfirmDialog/ConfirmDialog";
import { Icon } from "../../shared/components/Icon/Icon";
import { useMediaQuery } from "../../shared/hooks/useMediaQuery";
import { useSystemNotifications, type AttentionEvent } from "../notifications/useSystemNotifications";
import { AgentPanel } from "./components/AgentPanel/AgentPanel";
import { AuthorizationBubble } from "./components/AuthorizationBubble/AuthorizationBubble";
import { ConversationActions } from "./components/ConversationActions/ConversationActions";
import { CreationPanel } from "./components/CreationPanel/CreationPanel";
import { EditTopicDialog } from "./components/EditTopicDialog/EditTopicDialog";
import { MessageComposer } from "./components/MessageComposer/MessageComposer";
import { MessageList } from "./components/MessageList/MessageList";
import { ConversationDialog } from "./components/ConversationDialog/ConversationDialog";
import { NewAgentDialog, type NewAgent } from "./components/NewAgentDialog/NewAgentDialog";
import { NewTopicDialog } from "./components/NewTopicDialog/NewTopicDialog";
import { PanelResizer } from "./components/PanelResizer/PanelResizer";
import { SettingsDialog } from "./components/SettingsDialog/SettingsDialog";
import { TableStage } from "./components/TableStage/TableStage";
import { TopicList } from "./components/TopicList/TopicList";
import { usePanelWidth } from "./hooks/usePanelWidth";
import { firstOpenTopicId, mergeMessages, useRoundTableData } from "./hooks/useRoundTableData";
import "./RoundTable.scss";

interface ConfirmationRequest {
  title: string;
  message: string;
  confirmLabel: string;
  confirmIcon: string;
  icon: string;
  danger?: boolean;
  option?: ConfirmOption;
  onConfirm: (optionChecked: boolean) => Promise<void>;
}

export function RoundTable() {
  const { t, locale } = useTranslation();
  const {
    topics,
    topicsLoaded,
    setTopics,
    agents,
    messages,
    setMessages,
    tasks,
    setTasks,
    authorizations,
    activeId,
    setActiveId,
    activeIdRef,
    unreachable,
    initialTopicLoaded,
    hasMoreMessagesBefore,
    setHasMoreMessagesBefore,
    loadingOlderMessages,
    unreadTopicIds,
    applyTopics,
    refreshTopics,
    refreshAgents,
    refreshTasks,
    refreshAuthorizations,
    loadOlderMessages,
    syncAll,
  } = useRoundTableData();

  const [replyTo, setReplyTo] = useState<Message>();
  const [replyFocusRequest, setReplyFocusRequest] = useState<{ topicId: string; id: number }>();
  const [jumpToMessageId, setJumpToMessageId] = useState<string>();
  const [actionError, setActionError] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<"topics" | "agents">();
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(() => window.matchMedia("(max-width: 1180px)").matches);
  const [openCreation, setOpenCreation] = useState<{ messageId: string; attachmentId: string; leaving?: boolean }>();
  const [citedIds, setCitedIds] = useState<string[]>([]);
  const [mentionRequest, setMentionRequest] = useState<string>();
  const isPhone = useMediaQuery("(max-width: 720px)");
  const isWide = useMediaQuery("(min-width: 1181px)");
  const panel = usePanelWidth("table", leftPanelCollapsed);
  const creationPanel = usePanelWidth("creation", leftPanelCollapsed);
  const resizable = isWide && !rightPanelCollapsed;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [newAgentOpen, setNewAgentOpen] = useState(false);
  const [conversationDialogOpen, setConversationDialogOpen] = useState(false);
  const [editTopicId, setEditTopicId] = useState<string>();
  const [confirmation, setConfirmation] = useState<ConfirmationRequest>();

  const replyFocusRequestIdRef = useRef(0);
  const actionErrorTimerRef = useRef<number | undefined>(undefined);
  const activeTopic = topics.find((topic) => topic.id === activeId);
  const noTopic = topicsLoaded && !firstOpenTopicId(topics);
  const editedTopic = topics.find((topic) => topic.id === editTopicId);

  const showActionError = useCallback(() => {
    setActionError(true);
    if (actionErrorTimerRef.current) window.clearTimeout(actionErrorTimerRef.current);
    actionErrorTimerRef.current = window.setTimeout(() => setActionError(false), 4500);
  }, []);

  useEffect(() => () => {
    if (actionErrorTimerRef.current) window.clearTimeout(actionErrorTimerRef.current);
  }, []);

  useEffect(() => {
    setReplyTo(undefined);
    setMentionRequest(undefined);
  }, [activeId]);

  const activeTopicAgents = useMemo(() => {
    const participantIds = new Set((activeTopic?.participantIds || []).map((participantId) => participantId.toLowerCase()));
    return agents.filter((agent) => participantIds.has(agent.id.toLowerCase()));
  }, [activeTopic, agents]);

  const typingAgents = useMemo(() => agents.filter((agent) =>
    agent.status === "working" && agent.activeTopicId === activeId,
  ), [activeId, agents]);

  const attentionEvents = useMemo<AttentionEvent[]>(() => [
    ...messages.filter((message) => message.authorKind === "agent" && message.mentions.includes(HUMAN_MENTION)).map((message) => ({
      id: `mention:${message.id}`,
      kind: "mention" as const,
      title: t("roundTable.attention.mention.title", { name: message.authorName }),
      body: message.body.replace(/\s+/g, " ").trim().slice(0, 180) || t("roundTable.attention.mention.fallbackBody"),
    })),
    ...authorizations.filter((authorization) => authorization.status === "pending").map((authorization) => ({
      id: `authorization:${authorization.id}`,
      kind: "authorization" as const,
      title: t("roundTable.attention.authorization.title"),
      body: t("roundTable.attention.authorization.body", { name: authorization.requestedByName, action: authorization.action }),
    })),
    ...tasks.filter((task) => !task.archivedAt).flatMap((task) => task.approvals.filter((approval) => approval.status === "pending").map((approval) => ({
      id: `approval:${approval.id}`,
      kind: "approval" as const,
      title: t("roundTable.attention.approval.title"),
      body: t("roundTable.attention.approval.body", { title: task.title, action: approval.action }),
    }))),
  ], [authorizations, messages, t, tasks]);

  const notifications = useSystemNotifications(attentionEvents, Boolean(activeId && initialTopicLoaded));

  const createTopic = async ({ title, description }: { title: string; description: string }) => {
    const topic = await api.createTopic(title, description);
    setTopics((current) => [topic, ...current]);
    setActiveId(topic.id);
  };

  const updateTopic = async ({ title, description }: { title: string; description: string }) => {
    if (!editTopicId) return;
    const updated = await api.updateTopic(editTopicId, { title, description });
    setTopics((current) => current.map((candidate) => candidate.id === updated.id ? updated : candidate));
  };

  const sendMessage = useCallback(async (body: string, files: File[], replyToId?: string) => {
    if (!activeId) return;
    const attachments = await Promise.all(files.map((file) => api.uploadAttachment(activeId, file)));
    try {
      const message = await api.sendMessage(activeId, body, attachments.map((attachment) => attachment.id), replyToId);
      setMessages((current) => mergeMessages(current, [message]));
      void refreshTopics().catch(() => undefined);
    } catch (error) {
      await Promise.allSettled(attachments.map((attachment) => api.deleteAttachment(attachment.id)));
      throw error;
    }
  }, [activeId, refreshTopics, setMessages]);

  const replyToMessage = useCallback((message: Message) => {
    if (!activeId) return;
    setReplyTo(message);
    setReplyFocusRequest({ topicId: activeId, id: ++replyFocusRequestIdRef.current });
  }, [activeId]);

  const archiveTopic = async (topicId: string, archived: boolean) => {
    setActionError(false);
    try {
      await api.archiveTopic(topicId, archived);
      const nextTopics = await api.topics();
      applyTopics(nextTopics);
      if (archived && activeIdRef.current === topicId) setActiveId(firstOpenTopicId(nextTopics));
    } catch {
      showActionError();
    }
  };

  const resetTopic = (topicId: string) => {
    const topicTitle = topics.find((topic) => topic.id === topicId)?.title || t("roundTable.confirmations.fallbackTopicName");
    setConfirmation({
      title: t("roundTable.confirmations.resetTopic.title"),
      message: t("roundTable.confirmations.resetTopic.message", { topic: topicTitle }),
      confirmLabel: t("roundTable.confirmations.resetTopic.confirmLabel"),
      confirmIcon: "delete_history",
      icon: "delete_history",
      danger: true,
      onConfirm: async () => {
        await api.resetTopic(topicId);
        applyTopics(await api.topics());
        if (activeIdRef.current !== topicId) return;
        setMessages([]);
        setReplyTo(undefined);
        setHasMoreMessagesBefore(false);
        setTasks([]);
      },
    });
  };

  const deleteTopic = (topicId: string) => {
    const topicTitle = topics.find((topic) => topic.id === topicId)?.title || t("roundTable.confirmations.fallbackTopicName");
    const seatedIn = (topic: Topic, agent: Agent) => topic.participantIds.some((id) => id.toLowerCase() === agent.id.toLowerCase());
    const onlyHere = agents.filter((agent) => topics.every((topic) => seatedIn(topic, agent) === (topic.id === topicId)));
    setConfirmation({
      title: t("roundTable.confirmations.deleteTopic.title"),
      message: t("roundTable.confirmations.deleteTopic.message", { topic: topicTitle }),
      confirmLabel: t("roundTable.confirmations.deleteTopic.confirmLabel"),
      confirmIcon: "delete_forever",
      icon: "delete_forever",
      danger: true,
      option: onlyHere.length ? {
        label: t("roundTable.confirmations.deleteTopic.agents.label", { count: onlyHere.length }),
        detail: t("roundTable.confirmations.deleteTopic.agents.detail", { count: onlyHere.length, names: new Intl.ListFormat(locale).format(onlyHere.map((agent) => agent.name)) }),
      } : undefined,
      onConfirm: async (withAgents) => {
        await api.deleteTopic(topicId, withAgents ? onlyHere.map((agent) => agent.id) : []);
        void refreshAgents().catch(() => undefined);
        applyTopics(await api.topics());
      },
    });
  };

  const disconnectAgent = useCallback((agentId: string) => {
    const agent = agents.find((candidate) => candidate.id === agentId);
    const agentName = agent?.name || agentId;
    setConfirmation({
      title: t("roundTable.confirmations.disconnectAgent.title"),
      message: t("roundTable.confirmations.disconnectAgent.message", { agent: agentName }),
      confirmLabel: t("roundTable.confirmations.disconnectAgent.confirmLabel"),
      confirmIcon: "link_off",
      icon: "link_off",
      onConfirm: async () => {
        await api.disconnectAgent(agentId);
        await refreshAgents();
      },
    });
  }, [agents, refreshAgents, t]);

  const deleteAgent = (agentId: string) => {
    const agent = agents.find((candidate) => candidate.id === agentId);
    if (!agent) return;
    setConfirmation({
      title: t("roundTable.confirmations.deleteAgent.title"),
      message: t("roundTable.confirmations.deleteAgent.message", { agent: agent.name }),
      confirmLabel: t("roundTable.confirmations.deleteAgent.confirmLabel"),
      confirmIcon: "delete_forever",
      icon: "delete_forever",
      danger: true,
      onConfirm: async () => {
        await api.deleteAgent(agentId);
        await Promise.allSettled([refreshAgents(), refreshTopics()]);
      },
    });
  };

  const addParticipant = async (topicId: string, agentId: string) => {
    const topic = await api.addParticipant(topicId, agentId);
    setTopics((current) => current.map((candidate) => candidate.id === topic.id ? topic : candidate));
  };

  const welcome = async (topic: Topic, agentId: string) => {
    setTopics((current) => current.map((candidate) => candidate.id === topic.id ? topic : candidate));
    await refreshAgents();
    setMentionRequest(agentId);
  };

  const callConversation = async (conversation: Conversation, agentId: string, name: string) => {
    if (activeId) await welcome(await api.callConversation(activeId, conversation, agentId, name), agentId);
  };

  const createAgent = async (agent: NewAgent) => {
    if (activeId) await welcome(await api.createAgent(activeId, agent), agent.agentId);
  };

  const removeParticipant = async (topicId: string, agentId: string) => {
    try {
      const topic = await api.removeParticipant(topicId, agentId);
      setTopics((current) => current.map((candidate) => candidate.id === topic.id ? topic : candidate));
    } catch {
      showActionError();
    }
  };

  const createTask = async (input: { title: string; description: string; assignedAgentId?: string }) => {
    if (!activeId) return;
    try {
      await api.createTask({ topicId: activeId, ...input });
      await refreshTasks(activeId);
    } catch {
      showActionError();
    }
  };

  const addTaskInstruction = async (taskId: string, body: string) => {
    if (!activeId) return;
    try {
      await api.addTaskInstruction(taskId, body);
      await refreshTasks(activeId);
    } catch {
      showActionError();
    }
  };

  const resolveApproval = async (taskId: string, approvalId: string, decision: "approved" | "rejected", note?: string) => {
    if (!activeId) return false;
    try {
      await api.resolveApproval(taskId, approvalId, decision, note);
      await refreshTasks(activeId);
      return true;
    } catch {
      showActionError();
      return false;
    }
  };

  const cancelTask = (taskId: string) => {
    if (!activeId) return;
    const topicId = activeId;
    setConfirmation({
      title: t("roundTable.confirmations.cancelTask.title"),
      message: t("roundTable.confirmations.cancelTask.message"),
      confirmLabel: t("roundTable.confirmations.cancelTask.confirmLabel"),
      confirmIcon: "stop_circle",
      icon: "stop_circle",
      danger: true,
      onConfirm: async () => {
        await api.cancelTask(taskId);
        if (activeIdRef.current === topicId) await refreshTasks(topicId);
      },
    });
  };

  const archiveTask = async (taskId: string) => {
    if (!activeId) return;
    try {
      await api.archiveTask(taskId);
      await refreshTasks(activeId);
    } catch {
      showActionError();
    }
  };

  const unarchiveTask = async (taskId: string) => {
    if (!activeId) return;
    try {
      await api.unarchiveTask(taskId);
      await refreshTasks(activeId);
    } catch {
      showActionError();
    }
  };

  const deleteTask = (taskId: string) => {
    if (!activeId) return;
    const topicId = activeId;
    setConfirmation({
      title: t("roundTable.confirmations.deleteTask.title"),
      message: t("roundTable.confirmations.deleteTask.message"),
      confirmLabel: t("roundTable.confirmations.deleteTask.confirmLabel"),
      confirmIcon: "delete_forever",
      icon: "delete_forever",
      danger: true,
      onConfirm: async () => {
        await api.deleteTask(taskId);
        if (activeIdRef.current === topicId) await refreshTasks(topicId);
      },
    });
  };

  const resolveAuthorization = async (authorizationId: string, decision: "approved" | "rejected") => {
    if (!activeId) return false;
    try {
      await api.resolveAuthorization(authorizationId, decision);
      await refreshAuthorizations(activeId);
      return true;
    } catch {
      showActionError();
      return false;
    }
  };

  const closeMobilePanel = useCallback(() => setMobilePanel(undefined), []);
  const openTopic = useCallback((topicId: string) => {
    setActiveId(topicId);
    closeMobilePanel();
  }, [closeMobilePanel, setActiveId]);

  const selectSearchResult = useCallback((topicId: string, messageId: string) => {
    setActiveId(topicId);
    setJumpToMessageId(messageId);
    closeMobilePanel();
  }, [closeMobilePanel, setActiveId]);

  const creationOpenerRef = useRef<HTMLElement | null>(null);
  const showCreation = useCallback((messageId: string, attachmentId: string) => {
    const opener = document.activeElement;
    if (opener instanceof HTMLElement && !opener.closest(".creation-panel")) creationOpenerRef.current = opener;
    setOpenCreation({ messageId, attachmentId });
  }, []);
  // Over the conversation, it leaves before it is removed. Beside it, the conversation takes the room back.
  const leaveCreation = () => setOpenCreation((current) => current && !isWide ? { ...current, leaving: true } : undefined);
  const closeCreation = () => {
    leaveCreation();
    creationOpenerRef.current?.focus({ preventScroll: true });
  };
  // Leaves with its message: another topic, or a history that was cleared.
  const creationMessage = openCreation && messages.find((message) => message.id === openCreation.messageId);
  const creationShown = Boolean(creationMessage) && !openCreation?.leaving;
  const sidePanel = creationMessage ? creationPanel : panel;
  const sideResizable = isWide && (Boolean(creationMessage) || !rightPanelCollapsed);

  const clearJumpTarget = useCallback(() => setJumpToMessageId(undefined), []);

  const clearMentionRequest = useCallback(() => setMentionRequest(undefined), []);
  const railed = rightPanelCollapsed && !isPhone;
  const roundTableClassName = [
    "round-table",
    mobilePanel ? `round-table--${mobilePanel}-open` : "",
    leftPanelCollapsed ? "round-table--left-collapsed" : "",
    rightPanelCollapsed && !(creationMessage && isWide) ? "round-table--right-collapsed" : "",
    creationShown ? "round-table--creation-open" : "",
    sidePanel.resizing ? "round-table--resizing" : "",
  ].filter(Boolean).join(" ");

  const table = <TableStage
    key={activeId}
    layout={isPhone ? "arc" : railed ? "rail" : "round"}
    size={resizable ? panel.table : undefined}
    topicId={activeId}
    agents={activeTopicAgents}
    allAgents={agents}
    messages={messages}
    tasks={tasks}
    authorizations={authorizations}
    citedIds={citedIds}
    ready={initialTopicLoaded}
    unreachable={unreachable}
    onMention={setMentionRequest}
    onInvite={addParticipant}
    onNewAgent={() => setNewAgentOpen(true)}
    onCallConversation={() => setConversationDialogOpen(true)}
    onRemove={(topicId, agentId) => void removeParticipant(topicId, agentId)}
    onDisconnect={disconnectAgent}
    onDelete={deleteAgent}
  />;
  const decisions = <AuthorizationBubble key={activeId} requests={authorizations} tasks={tasks} onResolve={resolveAuthorization} onResolveApproval={resolveApproval} />;

  const panelStyle = sideResizable ? { "--panel-width": `${sidePanel.width}px` } as CSSProperties : undefined;

  return <section className={roundTableClassName} style={panelStyle}>
    <TopicList
      topics={topics}
      agents={agents}
      activeId={activeId}
      unreadTopicIds={unreadTopicIds}
      onSelect={openTopic}
      onSelectSearchResult={selectSearchResult}
      onCreate={() => { closeMobilePanel(); setNewTopicOpen(true); }}
      onEdit={(id) => { closeMobilePanel(); setEditTopicId(id); }}
      onArchive={(id, archived) => void archiveTopic(id, archived)}
      onReset={(id) => { closeMobilePanel(); resetTopic(id); }}
      onDelete={(id) => { closeMobilePanel(); deleteTopic(id); }}
      onOpenSettings={() => { closeMobilePanel(); setSettingsOpen(true); }}
      onCollapse={() => setLeftPanelCollapsed(true)}
      onMobileClose={closeMobilePanel}
    />
    <section className="round-table__conversation">
      <header className="round-table__header">
        <div className="round-table__topic">
          {leftPanelCollapsed && <button className="round-table__panel-toggle" onClick={() => setLeftPanelCollapsed(false)} aria-label={t("roundTable.header.showTopics")} title={t("roundTable.header.showTopics")} autoFocus><Icon name="left_panel_open" /></button>}
          <button className="round-table__mobile-nav" onClick={() => setMobilePanel("topics")} aria-label={t("roundTable.header.showTopics")}><Icon name="menu" /></button>
          <div className="round-table__topic-copy"><h1>{activeTopic?.title || t(noTopic ? "roundTable.header.noTopicTitle" : "roundTable.header.fallbackTitle")}</h1>{(!activeTopic || activeTopic.description) && <p>{activeTopic?.description || t(noTopic ? "roundTable.header.noTopicDescription" : "roundTable.header.fallbackDescription")}</p>}</div>
        </div>
        <div className="round-table__actions">
          <ConversationActions disabled={!activeId} archived={Boolean(activeTopic?.archivedAt)} onEdit={() => setEditTopicId(activeId)} onArchive={(archived) => activeId && void archiveTopic(activeId, archived)} onReset={() => activeId && resetTopic(activeId)} onDelete={() => activeId && deleteTopic(activeId)} />
        </div>
        <button className="round-table__mobile-participants" type="button" onClick={() => setMobilePanel("agents")} aria-label={t("roundTable.header.showParticipants")}><Icon name="checklist" /></button>
      </header>
      {isPhone && table}
      {actionError && <div className="round-table__toast" role="alert"><Icon name="error" /><span>{t("roundTable.error.actionFailed")}</span><button type="button" onClick={() => setActionError(false)} aria-label={t("common.close")}><Icon name="close" /></button></div>}
      {unreachable && !messages.length
        ? <div className="round-table__error"><Icon name="cloud_off" />{t("roundTable.error.unreachable")}</div>
        : <MessageList
            topicId={activeId}
            ready={initialTopicLoaded}
            messages={messages}
            agents={activeTopicAgents}
            typingAgents={typingAgents}
            hasMoreBefore={hasMoreMessagesBefore}
            loadingOlder={loadingOlderMessages}
            jumpToMessageId={jumpToMessageId}
            onJumpHandled={clearJumpTarget}
            onLoadOlder={loadOlderMessages}
            onReply={replyToMessage}
            onOpenTopic={openTopic}
            onOpenCreation={showCreation}
            onDisconnect={disconnectAgent}
          />}
      <div className="round-table__composer-area">
        {unreachable && messages.length > 0 && <p className="round-table__offline" role="status"><Icon name="cloud_off" />{t("roundTable.error.unreachable")}</p>}
        {(isPhone || railed) && <div className="round-table__decisions">{decisions}</div>}
        <MessageComposer
          key={activeId}
          topicId={activeId}
          agents={activeTopicAgents}
          topics={topics}
          disabled={!activeId || unreachable}
          replyTo={replyTo}
          replyFocusRequest={replyFocusRequest?.topicId === activeId ? replyFocusRequest?.id : undefined}
          mentionRequest={mentionRequest}
          onMentionHandled={clearMentionRequest}
          onCite={setCitedIds}
          onCancelReply={() => setReplyTo(undefined)}
          onSend={sendMessage}
        />
      </div>
    </section>
    <button className={`round-table__tablet-backdrop${creationShown || !rightPanelCollapsed ? " round-table__tablet-backdrop--shown" : ""}`} type="button" onClick={creationShown ? closeCreation : () => setRightPanelCollapsed(true)} aria-label={t(creationShown ? "creationPanel.close" : "roundTable.backdrop.closeParticipants")} />
    {sideResizable && <PanelResizer width={sidePanel.width} max={sidePanel.max} rest={sidePanel.rest} onResize={sidePanel.setWidth} onActiveChange={sidePanel.setResizing} />}
    {creationMessage && <CreationPanel
      key={creationMessage.id}
      message={creationMessage}
      attachmentId={openCreation!.attachmentId}
      leaving={!creationShown}
      onLeft={() => setOpenCreation(undefined)}
      onSelect={(attachmentId) => showCreation(creationMessage.id, attachmentId)}
      onReply={(message) => { if (!isWide) leaveCreation(); replyToMessage(message); }}
      onClose={closeCreation}
    />}
    <AgentPanel
      agents={agents}
      topics={topics.filter((topic) => !topic.archivedAt || topic.id === activeId)}
      activeTopicId={activeId}
      tasks={tasks}
      onDisconnect={(id) => void disconnectAgent(id)}
      onDeleteAgent={(id) => void deleteAgent(id)}
      onAddParticipant={addParticipant}
      onRemoveParticipant={removeParticipant}
      onRefreshAgents={refreshAgents}
      onCreateTask={createTask}
      onTaskInstruction={addTaskInstruction}
      onCancelTask={cancelTask}
      onArchiveTask={archiveTask}
      onUnarchiveTask={unarchiveTask}
      onDeleteTask={deleteTask}
      table={isPhone ? undefined : table}
      decisions={isPhone ? undefined : decisions}
      collapsed={railed}
      beside={resizable && panel.beside}
      onToggle={() => setRightPanelCollapsed((collapsed) => !collapsed)}
      onMobileClose={closeMobilePanel}
    />
    {mobilePanel && <button className="round-table__mobile-backdrop" onClick={closeMobilePanel} aria-label={t("roundTable.backdrop.closePanel")} />}
    {newAgentOpen && <NewAgentDialog agents={agents} onClose={() => setNewAgentOpen(false)} onCreate={createAgent} />}
    {conversationDialogOpen && <ConversationDialog agents={agents} topicTitle={activeTopic?.title ?? ""} onClose={() => setConversationDialogOpen(false)} onCall={callConversation} />}
    <NewTopicDialog open={newTopicOpen} onClose={() => setNewTopicOpen(false)} onCreate={createTopic} />
    <EditTopicDialog
      open={Boolean(editedTopic)}
      initialTitle={editedTopic?.title || ""}
      initialDescription={editedTopic?.description || ""}
      onClose={() => setEditTopicId(undefined)}
      onSave={updateTopic}
    />
    <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} notificationPermission={notifications.permission} notificationsEnabled={notifications.enabled} onToggleNotifications={() => void notifications.toggle()} onSync={syncAll} />
    <ConfirmDialog
      open={Boolean(confirmation)}
      title={confirmation?.title || t("confirmDialog.fallbackTitle")}
      message={confirmation?.message || ""}
      confirmLabel={confirmation?.confirmLabel}
      confirmIcon={confirmation?.confirmIcon || "check"}
      icon={confirmation?.icon || "help"}
      danger={confirmation?.danger}
      option={confirmation?.option}
      onClose={() => setConfirmation(undefined)}
      onConfirm={confirmation?.onConfirm || (async () => undefined)}
    />
  </section>;
}
