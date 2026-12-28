import type { Message } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { creationTitle } from "../CreationPanel/creations";
import "./PageCard.scss";

/** A page made by an agent, seen from afar: its own small picture, and one gesture to try it. */
export function PageCard({ attachment, onOpen }: { attachment: Message["attachments"][number]; onOpen: () => void }) {
  const { t } = useTranslation();
  const title = creationTitle(attachment.name);
  return <button type="button" className="page-card" onClick={onOpen} aria-label={t("pageCard.open", { name: title })}>
    <span className="page-card__preview" aria-hidden="true"><iframe src={api.pageUrl(attachment.id)} title={title} sandbox="allow-scripts" referrerPolicy="no-referrer" loading="lazy" scrolling="no" tabIndex={-1} /></span>
    <span className="page-card__caption"><strong>{title}</strong><span className="page-card__try"><Icon name="touch_app" />{t("pageCard.try")}</span></span>
  </button>;
}
