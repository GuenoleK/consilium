import { memo } from "react";
import type { Message } from "@consilium/core";
import { api, HUMAN_MENTION } from "../../../../core/api";
import { useTranslation, type Translate } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { RichText } from "../../../../shared/components/RichText/RichText";
import { useAuthorName } from "../../../../shared/hooks/useAuthorName";
import { formatFileSize } from "../../../../shared/utils/formatFileSize";
import { AgentToken } from "../AgentToken/AgentToken";
import { HUMAN_ID } from "../AgentToken/agentIdentity";
import { ThinkingDots } from "../AgentTypingIndicator/ThinkingDots";
import { conversationToolNames } from "../ConversationDialog/conversationTools";
import { creationKind } from "../CreationPanel/creations";
import { MediaGallery } from "./MediaGallery";
import { PageCard } from "./PageCard";

const formatTime = (value: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
const fileExtension = (name: string, fallback: string) =>
  name.includes(".") ? name.split(".").pop()?.toUpperCase() : fallback;

const renderAttachment = (attachment: Message["attachments"][number], t: Translate, locale: string) => {
  const url = api.attachmentUrl(attachment.id);
  if (attachment.mediaType.startsWith("audio/")) {
    return <div className="message-list__media"><audio src={url} controls preload="metadata" /><a href={url} target="_blank" rel="noreferrer">{attachment.name}</a></div>;
  }
  return <a className="message-list__file" href={api.attachmentUrl(attachment.id, true)} download title={t("messageList.download", { name: attachment.name })}>
    <Icon name="draft" />
    <strong>{attachment.name}</strong>
    <span><small>{fileExtension(attachment.name, t("common.fileKind.file"))}</small><small>{formatFileSize(attachment.size, t, locale)}</small></span>
    <Icon name="download" />
  </a>;
};

export interface MessageItemProps {
  message: Message;
  /** `born`: takes the place of the thinking dots. */
  arrival?: "born" | "arriving";
  highlighted: boolean;
  copyStatus?: "copied" | "failed";
  setArticleRef: (messageId: string, element: HTMLElement | null) => void;
  setBodyRef: (messageId: string, element: HTMLDivElement | null) => void;
  onJumpToMessage: (messageId: string) => void;
  onReply: (message: Message) => void;
  onCopy: (message: Message) => void;
  onOpenTopic: (topicId: string) => void;
  onOpenCreation: (messageId: string, attachmentId: string) => void;
}

export const MessageItem = memo(function MessageItem({
  message,
  arrival,
  highlighted,
  copyStatus,
  setArticleRef,
  setBodyRef,
  onJumpToMessage,
  onReply,
  onCopy,
  onOpenTopic,
  onOpenCreation,
}: MessageItemProps) {
  const { t, locale } = useTranslation();
  const displayName = useAuthorName();
  const authorDisplay = displayName(message);
  const body = message.notice
    ? [t(`messageList.notice.${message.notice.code}`, { name: message.notice.agentName, tool: conversationToolNames[message.notice.tool ?? "claude"] }), message.notice.detail].filter(Boolean).join("\n\n")
    : message.body;

  return <article
    className={`message-list__message message-list__message--${message.authorKind}${arrival ? ` message-list__message--${arrival}` : ""}${highlighted ? " message-list__message--highlighted" : ""}`}
    ref={(element) => setArticleRef(message.id, element)}
    tabIndex={-1}
  >
    <div className="message-list__avatar"><AgentToken id={message.authorKind === "human" ? HUMAN_ID : message.authorId} name={authorDisplay} /></div>
    <div className="message-list__content">
      <header>
        <strong>{authorDisplay}</strong>
        <span>{formatTime(message.createdAt, locale)}</span>
        {message.authorKind === "agent" && message.mentions.includes(HUMAN_MENTION) && <em title={t("messageList.toYou")}>{t("messageList.toYou")}</em>}
      </header>
      {message.replyTo && <button
        className="message-list__reply"
        type="button"
        onClick={() => onJumpToMessage(message.replyTo!.id)}
        aria-label={t("messageList.reply.jumpLabel", { name: displayName(message.replyTo) })}
        title={t("messageList.reply.jumpTitle")}
      >
        <Icon name="reply" />
        <span><strong>{displayName(message.replyTo)}</strong><small>{message.replyTo.body || t("common.attachment")}</small></span>
      </button>}
      {message.attachments.length > 0 && <>
        <MediaGallery attachments={message.attachments} onOpen={(attachmentId) => onOpenCreation(message.id, attachmentId)} />
        <div className="message-list__attachments">
          {message.attachments
            .filter((attachment) => !creationKind(attachment))
            .map((attachment) => <div key={attachment.id}>{renderAttachment(attachment, t, locale)}</div>)}
        </div>
      </>}
      {body && <div className="message-list__text">{arrival === "born" && <ThinkingDots leaving />}<div
        ref={(element) => setBodyRef(message.id, element)}
        className="message-list__body"
      >
        <RichText topicReferences={message.topicMentions} onTopicReference={onOpenTopic}>{body}</RichText>
      </div></div>}
      {message.attachments.filter((attachment) => creationKind(attachment) === "page").map((attachment) => <PageCard key={attachment.id} attachment={attachment} onOpen={() => onOpenCreation(message.id, attachment.id)} />)}
      <div className="message-list__actions">
        <button
          className="message-list__action message-list__reply-action"
          type="button"
          onClick={() => onReply(message)}
          aria-label={t("messageList.reply.actionLabel", { name: authorDisplay })}
        >
          <Icon name="reply" />{t("messageList.reply.action")}
        </button>
        {message.body && <button
          className={`message-list__action message-list__copy-action${copyStatus ? ` message-list__copy-action--${copyStatus}` : ""}`}
          type="button"
          onClick={() => onCopy(message)}
          aria-label={copyStatus ? t(copyStatus === "copied" ? "messageList.copy.copiedLabel" : "messageList.copy.failedLabel") : t("messageList.copy.label")}
          title={copyStatus ? t(copyStatus === "copied" ? "messageList.copy.copiedLabel" : "messageList.copy.failedLabel") : t("messageList.copy.title")}
        >
          <Icon name={copyStatus === "copied" ? "check" : "content_copy"} />
          {copyStatus ? t(copyStatus === "copied" ? "messageList.copy.copied" : "messageList.copy.failed") : t("messageList.copy.action")}
        </button>}
      </div>
    </div>
  </article>;
});
