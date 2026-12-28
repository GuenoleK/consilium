import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import "./ConversationActions.scss";

interface ConversationActionsProps {
  disabled?: boolean;
  topicTitle?: string;
  archived?: boolean;
  onEdit: () => void;
  onArchive: (archived: boolean) => void;
  onReset: () => void;
  onDelete: () => void;
}

export function ConversationActions({ disabled, topicTitle, archived = false, onEdit, onArchive, onReset, onDelete }: ConversationActionsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const label = topicTitle ? t("conversationActions.menuFor", { title: topicTitle }) : t("conversationActions.menu");

  // The menu opens in the top layer: the topic list scrolls and would cut it off.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const trigger = rootRef.current?.getBoundingClientRect();
    if (!open || !menu || !trigger) return;
    menu.showPopover();
    const below = trigger.bottom + 6;
    const fitsBelow = below + menu.offsetHeight <= window.innerHeight - 8;
    menu.style.top = `${fitsBelow ? below : Math.max(8, trigger.top - 6 - menu.offsetHeight)}px`;
    menu.style.left = `${Math.max(8, trigger.right - menu.offsetWidth)}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    const dismiss = () => setOpen(false);
    document.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
      document.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [open]);

  const act = (action: () => void) => () => { setOpen(false); action(); };

  return <div className="conversation-actions" ref={rootRef}>
    <button className="conversation-actions__trigger" type="button" disabled={disabled} onClick={() => setOpen((current) => !current)} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={t("conversationActions.menu")}><Icon name={topicTitle ? "more_vert" : "more_horiz"} /></button>
    {open && <div className="conversation-actions__menu" ref={menuRef} popover="manual" role="menu" aria-label={label}>
      <button type="button" role="menuitem" onClick={act(onEdit)}>{t("conversationActions.edit")}</button>
      <button type="button" role="menuitem" onClick={act(() => onArchive(!archived))}>{t(archived ? "conversationActions.unarchive" : "conversationActions.archive")}</button>
      <button type="button" role="menuitem" onClick={act(onReset)}>{t("conversationActions.reset")}</button>
      <button type="button" role="menuitem" onClick={act(onDelete)}>{t("conversationActions.delete")}</button>
    </div>}
  </div>;
}
