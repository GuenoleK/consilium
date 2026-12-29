import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Agent, AuthorizationRequest, ConsiliumEvent, ConsiliumTask, Message, Topic } from "@consilium/core";
import { api } from "../../../core/api";

const MESSAGE_PAGE_SIZE = 60;
const FALLBACK_SYNC_INTERVAL_MS = 30_000;
const TOPIC_READ_COUNTS_STORAGE_KEY = "consilium-topic-read-message-counts";

const readTopicFromUrl = () => {
  try {
    return new URLSearchParams(window.location.search).get("topic") || undefined;
  } catch {
    return undefined;
  }
};

const writeTopicToUrl = (topicId?: string) => {
  try {
    const url = new URL(window.location.href);
    if (topicId) url.searchParams.set("topic", topicId);
    else url.searchParams.delete("topic");
    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(null, "", next);
  } catch {
    // History API may be restricted in non-standard hosts.
  }
};

const readTopicReadCounts = (): Record<string, number> => {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(TOPIC_READ_COUNTS_STORAGE_KEY) || "{}");
    if (!value || typeof value !== "object") return {};
    return Object.entries(value).reduce<Record<string, number>>((counts, [topicId, count]) => {
      if (typeof count === "number" && Number.isFinite(count) && count >= 0) counts[topicId] = count;
      return counts;
    }, {});
  } catch {
    return {};
  }
};

const persistTopicReadCounts = (counts: Record<string, number>) => {
  try { window.localStorage.setItem(TOPIC_READ_COUNTS_STORAGE_KEY, JSON.stringify(counts)); } catch { /* Storage may be disabled. */ }
};

const isWindowForeground = () => document.visibilityState === "visible" && document.hasFocus();

export const mergeMessages = (current: Message[], next: Message[]) => {
  if (!next.length) return current;
  const byId = new Map(current.map((message) => [message.id, message]));
  next.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};

const sameAgents = (current: Agent[], next: Agent[]) =>
  current.length === next.length && current.every((agent, index) => {
    const candidate = next[index];
    return candidate?.id === agent.id
      && candidate.name === agent.name
      && candidate.model === agent.model
      && candidate.status === agent.status
      && candidate.conversation?.id === agent.conversation?.id
      && candidate.conversation?.open === agent.conversation?.open
      && candidate.activeTopicId === agent.activeTopicId
      && candidate.activeTopicTitle === agent.activeTopicTitle
      && JSON.stringify(candidate.readUpTo) === JSON.stringify(agent.readUpTo);
  });

const sameTasks = (current: ConsiliumTask[], next: ConsiliumTask[]) =>
  current.length === next.length && current.every((task, index) =>
    next[index]?.id === task.id && next[index]?.updatedAt === task.updatedAt);

const sameAuthorizations = (current: AuthorizationRequest[], next: AuthorizationRequest[]) =>
  current.length === next.length && current.every((authorization, index) =>
    next[index]?.id === authorization.id
      && next[index]?.status === authorization.status
      && next[index]?.consumedAt === authorization.consumedAt);

export const firstOpenTopicId = (topics: Topic[]) => topics.find((topic) => !topic.archivedAt)?.id;

const sameTopics = (current: Topic[], next: Topic[]) =>
  current.length === next.length && current.every((topic, index) => {
    const candidate = next[index];
    return candidate?.id === topic.id
      && candidate.title === topic.title
      && candidate.description === topic.description
      && candidate.updatedAt === topic.updatedAt
      && candidate.messageCount === topic.messageCount
      && candidate.mentionKey === topic.mentionKey
      && candidate.archivedAt === topic.archivedAt
      && candidate.participantIds.join("\u0000") === topic.participantIds.join("\u0000");
  });

export function useRoundTableData() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [topicsLoaded, setTopicsLoaded] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMoreMessagesBefore, setHasMoreMessagesBefore] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [tasks, setTasks] = useState<ConsiliumTask[]>([]);
  const [authorizations, setAuthorizations] = useState<AuthorizationRequest[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>(() => readTopicFromUrl());
  const [unreachable, setUnreachable] = useState(false);
  const [initialTopicLoaded, setInitialTopicLoaded] = useState(false);
  const [readMessageCounts, setReadMessageCounts] = useState<Record<string, number>>(readTopicReadCounts);

  const activeIdRef = useRef<string | undefined>(activeId);
  const messagesRef = useRef<Message[]>([]);
  const hadSseErrorRef = useRef(false);

  useEffect(() => {
    activeIdRef.current = activeId;
    writeTopicToUrl(activeId);
  }, [activeId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const applyTopics = useCallback((nextTopics: Topic[]) => {
    setTopicsLoaded(true);
    setTopics((current) => sameTopics(current, nextTopics) ? current : nextTopics);
    setActiveId((current) => {
      if (current && nextTopics.some((topic) => topic.id === current)) return current;
      return firstOpenTopicId(nextTopics);
    });
    setReadMessageCounts((current) => {
      let changed = false;
      const next = { ...current };
      Object.entries(next).forEach(([topicId, count]) => {
        const topic = nextTopics.find((candidate) => candidate.id === topicId);
        if (!topic) {
          delete next[topicId];
          changed = true;
        } else if (count > topic.messageCount) {
          next[topicId] = topic.messageCount;
          changed = true;
        }
      });
      if (!changed) return current;
      persistTopicReadCounts(next);
      return next;
    });
  }, []);

  const markTopicRead = useCallback((topicId: string, messageCount: number) => {
    setReadMessageCounts((current) => {
      if (current[topicId] === messageCount) return current;
      const next = { ...current, [topicId]: Math.max(0, messageCount) };
      persistTopicReadCounts(next);
      return next;
    });
  }, []);

  const unreadTopicIds = useMemo(() => new Set(
    topics.filter((topic) => topic.messageCount > (readMessageCounts[topic.id] ?? 0)).map((topic) => topic.id),
  ), [readMessageCounts, topics]);

  const loadInitialMessages = useCallback(async (topicId: string) => {
    try {
      const page = await api.messages(topicId, { limit: MESSAGE_PAGE_SIZE });
      if (activeIdRef.current !== topicId) return;
      setMessages(page.messages);
      setHasMoreMessagesBefore(page.hasMoreBefore);
      setUnreachable(false);
    } catch {
      if (activeIdRef.current === topicId) setUnreachable(true);
    }
  }, []);

  const refreshMessages = useCallback(async (topicId: string) => {
    const latestMessage = messagesRef.current.at(-1);
    if (!latestMessage) return loadInitialMessages(topicId);
    try {
      const next = await api.messagesSince(topicId, latestMessage.createdAt);
      if (activeIdRef.current !== topicId) return;
      setMessages((current) => mergeMessages(current, next));
      setUnreachable(false);
    } catch {
      if (activeIdRef.current === topicId) setUnreachable(true);
    }
  }, [loadInitialMessages]);

  const refreshAgents = useCallback(async () => {
    const next = await api.agents();
    setAgents((current) => sameAgents(current, next) ? current : next);
  }, []);

  const refreshTopics = useCallback(async () => {
    applyTopics(await api.topics());
  }, [applyTopics]);

  const refreshTasks = useCallback(async (topicId: string) => {
    const next = await api.tasks(topicId);
    if (activeIdRef.current !== topicId) return;
    setTasks((current) => sameTasks(current, next) ? current : next);
  }, []);

  const refreshAuthorizations = useCallback(async (topicId: string) => {
    const next = await api.authorizations(topicId);
    if (activeIdRef.current !== topicId) return;
    setAuthorizations((current) => sameAuthorizations(current, next) ? current : next);
  }, []);

  const syncAll = useCallback(async () => {
    const [nextTopics, nextAgents] = await Promise.all([api.topics(), api.agents()]);
    applyTopics(nextTopics);
    setAgents((current) => sameAgents(current, nextAgents) ? current : nextAgents);
    setUnreachable(false);
    const currentTopicId = activeIdRef.current || firstOpenTopicId(nextTopics);
    if (currentTopicId) {
      await Promise.all([
        loadInitialMessages(currentTopicId),
        refreshTasks(currentTopicId),
        refreshAuthorizations(currentTopicId),
      ]);
    }
  }, [applyTopics, loadInitialMessages, refreshAuthorizations, refreshTasks]);

  useEffect(() => {
    void Promise.all([api.topics(), api.agents()])
      .then(([nextTopics, nextAgents]) => {
        applyTopics(nextTopics);
        setAgents(nextAgents);
        setUnreachable(false);
      })
      .catch(() => setUnreachable(true));
  }, [applyTopics]);

  useEffect(() => {
    let cancelled = false;
    // Also runs when the last topic goes away: nothing of it may stay on screen.
    setInitialTopicLoaded(false);
    setMessages([]);
    setHasMoreMessagesBefore(false);
    setLoadingOlderMessages(false);
    setTasks([]);
    setAuthorizations([]);
    if (!activeId) return;
    void Promise.allSettled([
      loadInitialMessages(activeId),
      refreshTasks(activeId),
      refreshAuthorizations(activeId),
    ]).then(() => {
      if (!cancelled) setInitialTopicLoaded(true);
    });
    return () => { cancelled = true; };
  }, [activeId, loadInitialMessages, refreshAuthorizations, refreshTasks]);

  useEffect(() => {
    const refreshActiveTopic = (topicId: string) => {
      void refreshTopics().catch(() => undefined);
      void refreshMessages(topicId);
      void refreshAgents().catch(() => undefined);
      void refreshTasks(topicId).catch(() => undefined);
      void refreshAuthorizations(topicId).catch(() => undefined);
    };

    const eventSource = new EventSource(api.eventsUrl());
    eventSource.addEventListener("open", () => {
      if (hadSseErrorRef.current) {
        hadSseErrorRef.current = false;
        void syncAll().catch(() => undefined);
      }
    });
    eventSource.addEventListener("error", () => {
      hadSseErrorRef.current = true;
    });
    eventSource.addEventListener("update", (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as ConsiliumEvent;
        const currentTopicId = activeIdRef.current;
        if (payload.type === "topics") {
          void refreshTopics().catch(() => undefined);
        } else if (payload.type === "agents") {
          void refreshAgents().catch(() => undefined);
        } else if (payload.type === "messages" && currentTopicId && (!payload.topicId || payload.topicId === currentTopicId)) {
          void refreshMessages(currentTopicId);
        } else if (payload.type === "tasks" && currentTopicId && (!payload.topicId || payload.topicId === currentTopicId)) {
          void refreshTasks(currentTopicId).catch(() => undefined);
        } else if (payload.type === "authorizations" && currentTopicId && (!payload.topicId || payload.topicId === currentTopicId)) {
          void refreshAuthorizations(currentTopicId).catch(() => undefined);
        }
      } catch {
        // Ignore malformed SSE frames.
      }
    });

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const currentTopicId = activeIdRef.current;
      if (currentTopicId) refreshActiveTopic(currentTopicId);
      else void Promise.allSettled([refreshTopics(), refreshAgents()]);
    }, FALLBACK_SYNC_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const currentTopicId = activeIdRef.current;
      if (currentTopicId) refreshActiveTopic(currentTopicId);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      eventSource.close();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshAgents, refreshAuthorizations, refreshMessages, refreshTasks, refreshTopics, syncAll]);

  useEffect(() => {
    if (!activeId || !initialTopicLoaded) return;
    const markIfForeground = () => {
      if (!isWindowForeground()) return;
      const topic = topics.find((candidate) => candidate.id === activeId);
      if (topic) markTopicRead(topic.id, topic.messageCount);
    };
    markIfForeground();
    window.addEventListener("focus", markIfForeground);
    document.addEventListener("visibilitychange", markIfForeground);
    return () => {
      window.removeEventListener("focus", markIfForeground);
      document.removeEventListener("visibilitychange", markIfForeground);
    };
  }, [activeId, initialTopicLoaded, markTopicRead, topics]);

  const loadOlderMessages = useCallback(async () => {
    const topicId = activeIdRef.current;
    const oldestMessage = messagesRef.current[0];
    if (!topicId || !oldestMessage || loadingOlderMessages || !hasMoreMessagesBefore) return;
    setLoadingOlderMessages(true);
    try {
      const page = await api.messages(topicId, { before: oldestMessage.createdAt, limit: MESSAGE_PAGE_SIZE });
      if (activeIdRef.current !== topicId) return;
      setMessages((current) => mergeMessages(current, page.messages));
      setHasMoreMessagesBefore(page.hasMoreBefore);
    } finally {
      if (activeIdRef.current === topicId) setLoadingOlderMessages(false);
    }
  }, [hasMoreMessagesBefore, loadingOlderMessages]);

  return {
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
  };
}
