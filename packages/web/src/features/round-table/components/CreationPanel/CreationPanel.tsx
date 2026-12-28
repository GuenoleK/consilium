import { useEffect, useRef } from "react";
import type { Message } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { useAuthorName } from "../../../../shared/hooks/useAuthorName";
import { AgentToken } from "../AgentToken/AgentToken";
import { HUMAN_ID } from "../AgentToken/agentIdentity";
import { creationKind, creationsOf, creationTitle } from "./creations";
import "./CreationPanel.scss";

interface CreationPanelProps {
  message: Message;
  attachmentId: string;
  /** On its way out: `onLeft` is called once it is gone. */
  leaving: boolean;
  onLeft: () => void;
  onSelect: (attachmentId: string) => void;
  onReply: (message: Message) => void;
  onClose: () => void;
}

/** What an agent made, open beside the conversation: a page to try, or images to look at. */
export function CreationPanel({ message, attachmentId, leaving, onLeft, onSelect, onReply, onClose }: CreationPanelProps) {
  const { t } = useTranslation();
  const displayName = useAuthorName();
  const panelRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const creations = creationsOf(message);
  const index = Math.max(0, creations.findIndex((creation) => creation.id === attachmentId));
  const creation = creations[index];
  const kind = creationKind(creation);
  const title = creationTitle(creation.name);
  const url = api.attachmentUrl(creation.id);
  const author = displayName(message);

  // The keyboard follows the opening.
  useEffect(() => panelRef.current?.focus({ preventScroll: true }), []);

  const step = (offset: number) => onSelect(creations[(index + offset + creations.length) % creations.length].id);

  return <section
    ref={panelRef}
    className={`creation-panel${leaving ? " creation-panel--leaving" : ""}`}
    aria-label={t("creationPanel.label", { name: title })}
    tabIndex={-1}
    onAnimationEnd={(event) => { if (leaving && event.target === event.currentTarget) onLeft(); }}
    onKeyDown={(event) => {
      if (leaving) return;
      if (event.key === "Escape" && !document.fullscreenElement) onClose();
      if (creations.length < 2 || (event.target as Element).closest("video")) return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    }}
  >
    <header className="creation-panel__header">
      <span className="creation-panel__token"><AgentToken id={message.authorKind === "human" ? HUMAN_ID : message.authorId} name={author} /></span>
      <div className="creation-panel__copy"><h2 title={creation.name}>{title}</h2><p>{author}</p></div>
      <button className="creation-panel__reply" type="button" onClick={() => onReply(message)}><Icon name="reply" /><span className="creation-panel__reply-label">{t("creationPanel.reply")}</span></button>
      <a className="creation-panel__action" href={api.attachmentUrl(creation.id, true)} download aria-label={t("messageList.download", { name: creation.name })} title={t("messageList.download", { name: creation.name })}><Icon name="download" /></a>
      <button className="creation-panel__action" type="button" onClick={() => void stageRef.current?.requestFullscreen?.().catch(() => undefined)} aria-label={t("creationPanel.fullscreen")} title={t("creationPanel.fullscreen")}><Icon name="fullscreen" /></button>
      <button className="creation-panel__action" type="button" onClick={onClose} aria-label={t("creationPanel.close")} title={t("creationPanel.close")}><Icon name="close" /></button>
    </header>
    <div key={creation.id} ref={stageRef} className={`creation-panel__stage creation-panel__stage--${kind}`}>
      {kind === "page" && <iframe src={api.pageUrl(creation.id)} title={title} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" />}
      {kind === "image" && <img src={url} alt={creation.name} />}
      {kind === "video" && <video src={url} controls playsInline />}
    </div>
    {creations.length > 1 && <footer className="creation-panel__footer">
      <div className="creation-panel__film" role="group" aria-label={t("mediaGallery.label")}>
        {creations.map((candidate, position) => <button key={candidate.id} type="button" onClick={() => onSelect(candidate.id)} aria-pressed={position === index} aria-label={t("mediaGallery.open", { name: candidate.name })} title={candidate.name}>
          {creationKind(candidate) === "image" ? <img src={api.attachmentUrl(candidate.id)} alt="" /> : <Icon name={creationKind(candidate) === "video" ? "play_arrow" : "web"} />}
        </button>)}
      </div>
    </footer>}
  </section>;
}
