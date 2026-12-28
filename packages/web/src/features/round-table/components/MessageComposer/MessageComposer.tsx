import { memo, useEffect, useRef, useState } from "react";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_MB, type Agent, type Message, type Topic } from "@consilium/core";
import { ApiError } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { useAuthorName } from "../../../../shared/hooks/useAuthorName";
import { AttachmentList } from "./components/AttachmentList/AttachmentList";
import { MentionSuggestions, type MentionSuggestion } from "./components/MentionSuggestions/MentionSuggestions";
import { ConversationSuggestions } from "./components/ConversationSuggestions/ConversationSuggestions";
import { citedAgents } from "../TableStage/tableMoods";
import "./MessageComposer.scss";

interface MentionContext { kind: "agent" | "topic"; start: number; end: number; query: string; }
type SendErrorReason = "nonParticipant" | "generic";
const connectedStatuses = new Set<Agent["status"]>(["online", "listening", "working"]);
const draftDatabaseName = "consilium-composer-drafts";
const draftStoreName = "drafts";

interface ComposerDraft { body: string; files: File[]; }
const pendingDraftWrites = new Map<string, Promise<void>>();

const openDraftDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(draftDatabaseName, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(draftStoreName);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function readDraft(topicId: string): Promise<ComposerDraft | undefined> {
  await pendingDraftWrites.get(topicId);
  const database = await openDraftDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(draftStoreName, "readonly");
    const request = transaction.objectStore(draftStoreName).get(topicId);
    request.onsuccess = () => resolve(request.result as ComposerDraft | undefined);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function writeDraft(topicId: string, draft: ComposerDraft, remove = false) {
  const database = await openDraftDatabase();
  const transaction = database.transaction(draftStoreName, "readwrite");
  const store = transaction.objectStore(draftStoreName);
  if (remove) store.delete(topicId); else store.put(draft, topicId);
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

function queueDraftWrite(topicId: string, draft: ComposerDraft, remove = false) {
  const previousWrite = pendingDraftWrites.get(topicId) || Promise.resolve();
  const nextWrite = previousWrite
    .catch(() => undefined)
    .then(() => writeDraft(topicId, draft, remove));
  const settledWrite = nextWrite.catch(() => undefined);
  pendingDraftWrites.set(topicId, settledWrite);
  void settledWrite.then(() => {
    if (pendingDraftWrites.get(topicId) === settledWrite) pendingDraftWrites.delete(topicId);
  });
  return nextWrite;
}

export const MessageComposer = memo(function MessageComposer({ topicId, agents, topics, disabled, replyTo, replyFocusRequest, mentionRequest, onMentionHandled, onCite, onCancelReply, onSend }: {
  topicId?: string;
  agents: Agent[];
  topics: Topic[];
  disabled?: boolean;
  replyTo?: Message;
  replyFocusRequest?: number;
  /** Agent to address, asked from the table. */
  mentionRequest?: string;
  onMentionHandled: () => void;
  /** Agents cited in the draft. */
  onCite: (agentIds: string[]) => void;
  onCancelReply: () => void;
  onSend: (body: string, files: File[], replyToId?: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const displayName = useAuthorName();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mentionContext, setMentionContext] = useState<MentionContext>();
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [fileTooLarge, setFileTooLarge] = useState(false);
  const [sendError, setSendError] = useState<SendErrorReason>();
  const [renderedReply, setRenderedReply] = useState<Message | undefined>(replyTo);
  const [isReplyLeaving, setIsReplyLeaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isSubmittingRef = useRef(false);
  const hasLocalChangesRef = useRef(false);
  const latestDraftRef = useRef<ComposerDraft>({ body, files });
  const draftLoadVersionRef = useRef(0);
  const connectedAgents = agents.filter((agent) => connectedStatuses.has(agent.status));
  const filteredMentionAgents = connectedAgents
    .filter((agent) => !mentionContext?.query || agent.id.includes(mentionContext.query) || agent.name.toLowerCase().includes(mentionContext.query));
  const includeAllMention = connectedAgents.length > 0
    && (!mentionContext?.query || "all".includes(mentionContext.query) || "tous".includes(mentionContext.query));
  const mentionSuggestions: MentionSuggestion[] = [
    ...(includeAllMention ? [{ kind: "all" as const, id: "all" as const }] : []),
    ...filteredMentionAgents.map((agent) => ({ kind: "agent" as const, id: agent.id, agent })),
  ].slice(0, 8);
  const conversationSuggestions = topics
    .filter((topic) => topic.id !== topicId)
    .filter((topic) => !mentionContext?.query || topic.mentionKey.includes(mentionContext.query) || topic.title.toLowerCase().includes(mentionContext.query))
    .slice(0, 8);

  useEffect(() => { latestDraftRef.current = { body, files }; }, [body, files]);
  useEffect(() => {
    if (!topicId) return;
    const loadVersion = ++draftLoadVersionRef.current;
    let cancelled = false;
    void readDraft(topicId).then((draft) => {
      if (!cancelled && loadVersion === draftLoadVersionRef.current && draft && !hasLocalChangesRef.current) {
        setBody(draft.body);
        setFiles(draft.files);
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [topicId]);
  useEffect(() => {
    if (!topicId || !hasLocalChangesRef.current) return;
    const timer = window.setTimeout(() => { void queueDraftWrite(topicId, latestDraftRef.current).catch(() => undefined); }, 250);
    return () => window.clearTimeout(timer);
  }, [body, files, topicId]);
  useEffect(() => () => {
    if (topicId && hasLocalChangesRef.current) void queueDraftWrite(topicId, latestDraftRef.current).catch(() => undefined);
  }, [topicId]);
  useEffect(() => {
    if (replyTo) {
      setRenderedReply(replyTo);
      setIsReplyLeaving(false);
    } else if (renderedReply) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setRenderedReply(undefined);
      else setIsReplyLeaving(true);
    }
  }, [replyTo, renderedReply]);
  useEffect(() => {
    if (!replyFocusRequest || disabled || isSending) return;
    const frame = window.requestAnimationFrame(() => textareaRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [disabled, isSending, replyFocusRequest]);

  const citedKey = citedAgents(body, connectedAgents.map((agent) => agent.id)).join(" ");
  useEffect(() => onCite(citedKey ? citedKey.split(" ") : []), [citedKey, onCite]);
  useEffect(() => {
    if (!mentionRequest) return;
    markLocalChange();
    setBody((current) => `${current}${current && !/\s$/.test(current) ? " " : ""}@${mentionRequest} `);
    onMentionHandled();
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
    });
  }, [mentionRequest, onMentionHandled]);

  const markLocalChange = () => {
    hasLocalChangesRef.current = true;
    draftLoadVersionRef.current += 1;
    setSendError(undefined);
  };

  const addFiles = (candidates: File[]) => {
    const accepted = candidates.filter((file) => file.size <= MAX_ATTACHMENT_BYTES);
    if (accepted.length) markLocalChange();
    setFiles((current) => [...current, ...accepted]);
    setFileTooLarge(accepted.length !== candidates.length);
  };
  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (disabled || isSending) return;
    const pastedImages = Array.from(event.clipboardData.items)
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .flatMap((item) => {
        const file = item.getAsFile();
        return file ? [file] : [];
      });
    if (!pastedImages.length) return;
    event.preventDefault();
    addFiles(pastedImages);
  };
  const updateMentionContext = (value: string, cursor: number) => {
    const match = value.slice(0, cursor).match(/(?:^|\s)([@#])([\p{L}\p{N}_-]*)$/u);
    setMentionContext(match ? { kind: match[1] === "@" ? "agent" : "topic", start: cursor - match[2].length - 1, end: cursor, query: match[2].toLowerCase() } : undefined);
    setActiveMentionIndex(0);
  };
  const selectMention = (suggestion: MentionSuggestion) => {
    if (!mentionContext) return;
    const nextBody = `${body.slice(0, mentionContext.start)}@${suggestion.id} ${body.slice(mentionContext.end)}`;
    const cursor = mentionContext.start + suggestion.id.length + 2;
    markLocalChange();
    setBody(nextBody);
    setMentionContext(undefined);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(cursor, cursor);
    });
  };
  const selectTopic = (topic: Topic) => {
    if (!mentionContext) return;
    const nextBody = `${body.slice(0, mentionContext.start)}#${topic.mentionKey} ${body.slice(mentionContext.end)}`;
    const cursor = mentionContext.start + topic.mentionKey.length + 2;
    markLocalChange();
    setBody(nextBody);
    setMentionContext(undefined);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(cursor, cursor);
    });
  };
  const activeSuggestions = mentionContext?.kind === "topic" ? conversationSuggestions : mentionSuggestions;
  const activeSuggestionId = mentionContext?.kind === "topic"
    ? conversationSuggestions[activeMentionIndex]?.mentionKey
    : mentionSuggestions[activeMentionIndex]?.id;
  const submit = async () => {
    if (isSubmittingRef.current || isSending || (!body.trim() && !files.length)) return;
    isSubmittingRef.current = true;
    const startedAt = Date.now();
    let sent = false;
    draftLoadVersionRef.current += 1;
    setMentionContext(undefined);
    setSendError(undefined);
    setIsSending(true);
    try {
      // Give the browser one frame to render the sending state before uploading large media.
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      await onSend(body.trim() || t("messageComposer.defaultFileMessage"), files, replyTo?.id);
      setBody("");
      setFiles([]);
      setFileTooLarge(false);
      onCancelReply();
      hasLocalChangesRef.current = false;
      if (topicId) void queueDraftWrite(topicId, { body: "", files: [] }, true).catch(() => undefined);
      sent = true;
      const remainingFeedbackTime = Math.max(0, 450 - (Date.now() - startedAt));
      if (remainingFeedbackTime) await new Promise((resolve) => window.setTimeout(resolve, remainingFeedbackTime));
    } catch (error) {
      if (error instanceof ApiError && /not participating/i.test(error.message)) setSendError("nonParticipant");
      else setSendError("generic");
    } finally {
      isSubmittingRef.current = false;
      setIsSending(false);
    }
    if (sent) requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const sendLabel = isSending
    ? t(files.length ? "messageComposer.send.sendingMedia" : "messageComposer.send.sending")
    : t("messageComposer.send.idle");

  return <div className="message-composer">
    <div
      className={`message-composer__box${isDraggingFiles ? " message-composer__box--dragging" : ""}`}
      onDragEnter={(event) => { event.preventDefault(); setIsDraggingFiles(true); }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDraggingFiles(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsDraggingFiles(false);
        addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {renderedReply && <div
        className={`message-composer__reply${isReplyLeaving ? " message-composer__reply--leaving" : ""}`}
        aria-label={t("messageComposer.replyTo", { name: displayName(renderedReply) })}
        onAnimationEnd={() => { if (isReplyLeaving) setRenderedReply(undefined); }}
      >
        <span className="message-composer__reply-icon"><Icon name="reply" /></span>
        <span className="message-composer__reply-copy"><strong>{t("messageComposer.replyTo", { name: displayName(renderedReply) })}</strong><small>{renderedReply.body || t("common.attachment")}</small></span>
        <button type="button" onClick={onCancelReply} disabled={isSending} aria-label={t("messageComposer.cancelReply")}><Icon name="close" /></button>
      </div>}
      {files.length > 0 && <AttachmentList files={files} onRemove={(index) => { markLocalChange(); setFiles((current) => current.filter((_, candidate) => candidate !== index)); }} />}
      <textarea
        ref={textareaRef}
        value={body}
        disabled={disabled || isSending}
        onChange={(event) => { markLocalChange(); setBody(event.target.value); updateMentionContext(event.target.value, event.target.selectionStart); }}
        onClick={(event) => updateMentionContext(event.currentTarget.value, event.currentTarget.selectionStart)}
        onPaste={handlePaste}
        onKeyDown={(event) => {
          if (mentionContext && activeSuggestions.length) {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setActiveMentionIndex((current) => (current + (event.key === "ArrowDown" ? 1 : activeSuggestions.length - 1)) % activeSuggestions.length);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              if (mentionContext.kind === "topic") selectTopic(conversationSuggestions[activeMentionIndex]);
              else selectMention(mentionSuggestions[activeMentionIndex]);
              return;
            }
            if (event.key === "Escape") { event.preventDefault(); setMentionContext(undefined); return; }
          }
          const isMobileComposer = window.matchMedia("(max-width: 720px)").matches;
          if (event.key === "Enter" && !event.shiftKey && !isMobileComposer && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void submit();
          }
        }}
        placeholder={t("messageComposer.placeholder")}
        aria-label={t("messageComposer.label")}
        aria-autocomplete="list"
        aria-controls={mentionContext && activeSuggestions.length ? (mentionContext.kind === "topic" ? "conversation-suggestions" : "mention-suggestions") : undefined}
        aria-activedescendant={mentionContext && activeSuggestions.length ? (mentionContext.kind === "topic" ? `conversation-option-${activeSuggestionId}` : `mention-option-${activeSuggestionId}`) : undefined}
      />
      {sendError && <p className="message-composer__error" role="alert"><Icon name="error" />{t(sendError === "nonParticipant" ? "messageComposer.errors.nonParticipant" : "messageComposer.errors.sendFailed")}</p>}
      {mentionContext?.kind === "agent" && mentionSuggestions.length > 0 && <MentionSuggestions suggestions={mentionSuggestions} activeIndex={activeMentionIndex} onSelect={selectMention} />}
      {mentionContext?.kind === "topic" && conversationSuggestions.length > 0 && <ConversationSuggestions topics={conversationSuggestions} activeIndex={activeMentionIndex} onSelect={selectTopic} />}
      <input ref={inputRef} className="message-composer__file-input" type="file" multiple accept="image/*,video/*,audio/*,.pdf,.txt,.md,.json" onChange={(event) => { addFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
      {isDraggingFiles && <div className="message-composer__drop-hint"><Icon name="upload_file" />{t("messageComposer.dropHint")}</div>}
      <div className="message-composer__tools">
        <button type="button" disabled={isSending} onClick={() => inputRef.current?.click()} aria-label={t("messageComposer.attach")}><Icon name="add" /></button>
        <span className={fileTooLarge ? "message-composer__limit message-composer__limit--error" : "message-composer__limit"} role={fileTooLarge ? "alert" : undefined}>{isSending ? t(files.length ? "messageComposer.status.sendingMedia" : "messageComposer.status.sending") : t(fileTooLarge ? "messageComposer.fileTooLarge" : "messageComposer.limit", { size: MAX_ATTACHMENT_MB })}</span>
        <button type="button" className={`message-composer__send${isSending ? " message-composer__send--sending" : ""}`} disabled={(!body.trim() && !files.length) || disabled || isSending} onClick={() => void submit()} aria-label={sendLabel} title={sendLabel} aria-busy={isSending}><Icon name="arrow_upward" />{!isSending && <span className="message-composer__send-label">{t("messageComposer.send.idle")}</span>}</button>
      </div>
    </div>
    <small>{t("messageComposer.hint")}</small>
  </div>;
});
