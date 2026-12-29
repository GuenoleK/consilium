import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Agent, Message } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { useThinkingAgents } from "./useThinkingAgents";
import { AgentTypingIndicator } from "../AgentTypingIndicator/AgentTypingIndicator";
import { formatMessageDayLabel, localDayKey } from "./groupMessageDates";
import { MessageItem } from "./MessageItem";
import { UnreadNotice } from "../UnreadNotice/UnreadNotice";
import { unreadMentions } from "../UnreadNotice/unreadMentions";
import "./MessageList.scss";

const REPLY_TARGET_HIGHLIGHT_DURATION = 1800;

const copyRenderedRichText = (element: HTMLElement) => {
  const selection = window.getSelection();
  if (!selection) return false;
  const previousRanges = Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange());
  const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);

  try {
    return document.execCommand("copy");
  } finally {
    selection.removeAllRanges();
    previousRanges.forEach((previousRange) => selection.addRange(previousRange));
    activeElement?.focus({ preventScroll: true });
  }
};

const copyRichText = async (element: HTMLElement, fallback: string) => {
  const html = element.querySelector(".rich-text")?.innerHTML || element.innerHTML;
  const text = fallback.trim();

  try {
    if (copyRenderedRichText(element)) return;
  } catch {
    // Continue with the asynchronous Clipboard API below.
  }

  if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function") {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      })]);
      return;
    } catch {
      // Fall back to the plain-text Clipboard API below.
    }
  }

  if (typeof navigator.clipboard?.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Report an unsupported clipboard operation below.
    }
  }

  throw new Error("Copying is not available in this browser.");
};

type CopyFeedback = { messageId: string; status: "copied" | "failed" };

/** The row at the top of the thread, and the line it shows there: a part of the row, or the space above it. */
type ReadingPlace = { row: Element; part: number; above: number };

const readingPlace = (list: HTMLElement): ReadingPlace | undefined => {
  const top = list.getBoundingClientRect().top;
  const row = Array.from(list.children).find((child) => child.getBoundingClientRect().bottom > top);
  if (!row) return undefined;
  const box = row.getBoundingClientRect();
  return { row, part: Math.max(0, top - box.top) / box.height, above: Math.max(0, box.top - top) };
};

const RECENT_MS = 15_000;
type Arrival = "born" | "arriving";

export const MessageList = memo(function MessageList({
  topicId,
  ready,
  messages,
  agents,
  typingAgents,
  hasMoreBefore,
  loadingOlder,
  jumpToMessageId,
  onJumpHandled,
  onLoadOlder,
  onReply,
  onOpenTopic,
  onOpenCreation,
  onDisconnect,
}: {
  topicId?: string;
  ready: boolean;
  messages: Message[];
  /** Those seated in this topic. */
  agents: Agent[];
  typingAgents: Agent[];
  hasMoreBefore: boolean;
  loadingOlder: boolean;
  jumpToMessageId?: string;
  onJumpHandled?: () => void;
  onLoadOlder: () => Promise<void>;
  onReply: (message: Message) => void;
  onOpenTopic: (topicId: string) => void;
  onOpenCreation: (messageId: string, attachmentId: string) => void;
  onDisconnect: (agentId: string) => void;
}) {
  const { t, locale } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const shouldFollowRef = useRef(true);
  const knownMessageIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const prependScrollPositionRef = useRef<{ height: number; top: number } | undefined>(undefined);
  const isPrependingRef = useRef(false);
  const readingPlaceRef = useRef<ReadingPlace | undefined>(undefined);
  const observedSizeRef = useRef({ width: 0, height: 0 });
  const restoredTopRef = useRef<number | undefined>(undefined);
  const messageRefs = useRef(new Map<string, HTMLElement>());
  const bodyRefs = useRef(new Map<string, HTMLDivElement>());
  const copyFeedbackTimerRef = useRef<number | undefined>(undefined);
  const replyTargetHighlightTimerRef = useRef<number | undefined>(undefined);
  const jumpLoadInFlightRef = useRef(false);
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>();
  const [highlightedMessageId, setHighlightedMessageId] = useState<string>();
  const [pendingReplyTargetId, setPendingReplyTargetId] = useState<string>();
  const [arrivals, setArrivals] = useState<Record<string, Arrival>>({});
  const { thinking, answer } = useThinkingAgents(typingAgents, topicId);

  useEffect(() => () => {
    if (copyFeedbackTimerRef.current) window.clearTimeout(copyFeedbackTimerRef.current);
    if (replyTargetHighlightTimerRef.current) window.clearTimeout(replyTargetHighlightTimerRef.current);
  }, []);

  // Runs before paint: the thinking row leaves in the frame where its answer appears.
  useLayoutEffect(() => {
    if (!ready || !initializedRef.current || isPrependingRef.current || document.visibilityState !== "visible") return;
    const next = messages.filter((message) => !knownMessageIdsRef.current.has(message.id) && Date.now() - Date.parse(message.createdAt) < RECENT_MS);
    if (!next.length) return;
    const answering = thinking.filter(({ agent }) => next.some((message) => message.authorId === agent.id)).map(({ agent }) => agent.id);
    setArrivals((current) => ({ ...current, ...Object.fromEntries(next.map((message) => [message.id, answering.includes(message.authorId) ? "born" : "arriving"])) }));
    if (answering.length) answer(answering);
    // Only a change of messages can bring an arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  useLayoutEffect(() => {
    const list = listRef.current;
    const previousPosition = prependScrollPositionRef.current;
    if (list && previousPosition) {
      list.scrollTop = previousPosition.top + list.scrollHeight - previousPosition.height;
      prependScrollPositionRef.current = undefined;
      isPrependingRef.current = false;
    } else if (list && shouldFollowRef.current) list.scrollTop = list.scrollHeight;
    knownMessageIdsRef.current = new Set(messages.map((message) => message.id));
    initializedRef.current = true;
  }, [messages]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && shouldFollowRef.current && !prependScrollPositionRef.current) list.scrollTop = list.scrollHeight;
  }, [thinking.length]);

  // A decision or a longer draft takes room from the thread: keep its end in view.
  // A new width moves every line: keep the one being read in place.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => {
      const place = readingPlaceRef.current;
      if (shouldFollowRef.current) list.scrollTop = list.scrollHeight;
      else if (list.clientWidth !== observedSizeRef.current.width && place?.row.isConnected) {
        const box = place.row.getBoundingClientRect();
        list.scrollTop += box.top + place.part * box.height - place.above - list.getBoundingClientRect().top;
        restoredTopRef.current = list.scrollTop;
      }
      observedSizeRef.current = { width: list.clientWidth, height: list.clientHeight };
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const loadOlder = useCallback(() => {
    const list = listRef.current;
    if (list) {
      prependScrollPositionRef.current = { height: list.scrollHeight, top: list.scrollTop };
      shouldFollowRef.current = false;
      isPrependingRef.current = true;
    }
    return onLoadOlder();
  }, [onLoadOlder]);

  const highlightMessage = useCallback((messageId: string) => {
    setHighlightedMessageId(messageId);
    if (replyTargetHighlightTimerRef.current) window.clearTimeout(replyTargetHighlightTimerRef.current);
    replyTargetHighlightTimerRef.current = window.setTimeout(() => setHighlightedMessageId(undefined), REPLY_TARGET_HIGHLIGHT_DURATION);
  }, []);

  const scrollToMessage = useCallback((messageId: string) => {
    const target = messageRefs.current.get(messageId);
    if (!target) return false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    target.focus({ preventScroll: true });
    highlightMessage(messageId);
    return true;
  }, [highlightMessage]);

  const jumpToMessage = useCallback((messageId: string) => {
    if (scrollToMessage(messageId)) return;
    setPendingReplyTargetId(messageId);
  }, [scrollToMessage]);

  useEffect(() => {
    if (!jumpToMessageId) return;
    jumpToMessage(jumpToMessageId);
    onJumpHandled?.();
  }, [jumpToMessage, jumpToMessageId, onJumpHandled]);

  useEffect(() => {
    if (!pendingReplyTargetId) return;
    if (scrollToMessage(pendingReplyTargetId)) {
      setPendingReplyTargetId(undefined);
      return;
    }
    if (!hasMoreBefore) {
      setPendingReplyTargetId(undefined);
      return;
    }
    if (loadingOlder || jumpLoadInFlightRef.current) return;
    jumpLoadInFlightRef.current = true;
    void loadOlder()
      .catch(() => undefined)
      .finally(() => {
        jumpLoadInFlightRef.current = false;
      });
  }, [hasMoreBefore, loadingOlder, loadOlder, messages, pendingReplyTargetId, scrollToMessage]);

  useEffect(() => {
    if (messages.length === 0) setPendingReplyTargetId(undefined);
  }, [messages.length]);

  const copyMessage = useCallback(async (message: Message) => {
    const bodyElement = bodyRefs.current.get(message.id);
    if (!bodyElement || !message.body) return;

    try {
      await copyRichText(bodyElement, message.body);
      setCopyFeedback({ messageId: message.id, status: "copied" });
    } catch {
      setCopyFeedback({ messageId: message.id, status: "failed" });
    }
    if (copyFeedbackTimerRef.current) window.clearTimeout(copyFeedbackTimerRef.current);
    copyFeedbackTimerRef.current = window.setTimeout(() => setCopyFeedback(undefined), 1800);
  }, []);

  const setArticleRef = useCallback((messageId: string, element: HTMLElement | null) => {
    if (element) messageRefs.current.set(messageId, element);
    else messageRefs.current.delete(messageId);
  }, []);

  const setBodyRef = useCallback((messageId: string, element: HTMLDivElement | null) => {
    if (element) bodyRefs.current.set(messageId, element);
    else bodyRefs.current.delete(messageId);
  }, []);

  const followEnd = useCallback(() => {
    const list = listRef.current;
    if (list && shouldFollowRef.current) list.scrollTop = list.scrollHeight;
  }, []);

  const unread = useMemo(() => unreadMentions(messages, agents), [agents, messages]);
  const nowDate = new Date();
  const dayLabels = { today: t("messageList.today"), yesterday: t("messageList.yesterday") };

  return <div
    className="message-list"
    ref={listRef}
    onScroll={(event) => {
      const list = event.currentTarget;
      const { width, height } = observedSizeRef.current;
      // Not a gesture: the thread has just been put back, or is about to be.
      if (list.scrollTop === restoredTopRef.current || list.clientWidth !== width || list.clientHeight !== height) return;
      restoredTopRef.current = undefined;
      readingPlaceRef.current = readingPlace(list);
      shouldFollowRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    }}
  >
    {hasMoreBefore && <div className="message-list__history"><button type="button" onClick={loadOlder} disabled={loadingOlder}>{loadingOlder ? t("messageList.loading") : t("messageList.loadOlder")}</button></div>}
    {messages.map((message, index) => {
      const currentDayKey = localDayKey(message.createdAt);
      const previousDayKey = index > 0 ? localDayKey(messages[index - 1].createdAt) : undefined;
      const showDaySeparator = currentDayKey !== previousDayKey;
      return <div key={message.id}>
        {showDaySeparator && <div className="message-list__day"><span>{formatMessageDayLabel(message.createdAt, nowDate, locale, dayLabels)}</span></div>}
        <MessageItem
          message={message}
          arrival={arrivals[message.id]}
          highlighted={message.id === highlightedMessageId}
          copyStatus={copyFeedback?.messageId === message.id ? copyFeedback.status : undefined}
          setArticleRef={setArticleRef}
          setBodyRef={setBodyRef}
          onJumpToMessage={jumpToMessage}
          onReply={onReply}
          onCopy={(candidate) => void copyMessage(candidate)}
          onOpenTopic={onOpenTopic}
          onOpenCreation={onOpenCreation}
        />
        {unread.get(message.id)?.map((agent) => <UnreadNotice key={agent.id} agent={agent} onShown={followEnd} onDisconnect={onDisconnect} />)}
      </div>;
    })}
    <AgentTypingIndicator thinking={thinking} />
    {ready && !messages.length && !thinking.length && <div className="message-list__empty"><strong>{t("messageList.empty.title")}</strong><p>{t("messageList.empty.text")}</p></div>}
  </div>;
});
