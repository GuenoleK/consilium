import type { Message } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { creationKind } from "../CreationPanel/creations";
import "./MediaGallery.scss";

export function MediaGallery({ attachments, onOpen }: { attachments: Message["attachments"]; onOpen: (attachmentId: string) => void }) {
  const { t } = useTranslation();
  const media = attachments.filter((attachment) => ["image", "video"].includes(creationKind(attachment) ?? ""));
  if (media.length === 0) return null;

  return <ul className="media-gallery" aria-label={t("mediaGallery.label")}>
    {media.map((attachment) => {
      const url = api.attachmentUrl(attachment.id);
      const isVideo = creationKind(attachment) === "video";
      return <li className="media-gallery__item" key={attachment.id}>
        <button type="button" className="media-gallery__preview" onClick={() => onOpen(attachment.id)} aria-label={t("mediaGallery.open", { name: attachment.name })}>
          {isVideo
            ? <video src={url} muted playsInline preload="metadata" aria-hidden="true" />
            : <img src={url} alt={attachment.name} loading="lazy" decoding="async" />}
          {isVideo && <span className="media-gallery__play"><Icon name="play_arrow" filled /></span>}
        </button>
        <span className="media-gallery__name" title={attachment.name}>{attachment.name}</span>
      </li>;
    })}
  </ul>;
}
