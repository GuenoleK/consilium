import type { Conversation } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { conversationToolNames } from "./conversationTools";

const formatDay = (value: string, locale: string) => {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", ...(sameYear ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }) }).format(date);
};

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) || path;

export function ConversationItem({ conversation, selected, onSelect }: { conversation: Conversation; selected: boolean; onSelect: () => void }) {
  const { t, locale } = useTranslation();
  return <label className={`conversation-dialog__item${selected ? " conversation-dialog__item--selected" : ""}`}>
    <input type="radio" name="conversation" checked={selected} onChange={onSelect} />
    <strong>{conversation.title}</strong>
    <small title={conversation.cwd}>{t(`conversationDialog.item.${conversation.inviteOnly ? "inviteDetails" : conversation.open ? "openDetails" : "details"}`, { tool: conversationToolNames[conversation.tool], folder: folderName(conversation.cwd), date: formatDay(conversation.updatedAt, locale) })}</small>
    <span className={`conversation-dialog__tool conversation-dialog__tool--${conversation.tool}`}>{conversationToolNames[conversation.tool]}</span>
  </label>;
}
