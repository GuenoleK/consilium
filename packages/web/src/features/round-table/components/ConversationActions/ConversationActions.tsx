import { useEffect, useRef, useState } from "react";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import "./ConversationActions.scss";

interface ConversationActionsProps {
  disabled?: boolean;
  onEdit: () => void;
  onReset: () => void;
  onDelete: () => void;
}

export function ConversationActions({ disabled, onEdit, onReset, onDelete }: ConversationActionsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const act = (action: () => void) => () => { setOpen(false); action(); };

  return <div className="conversation-actions" ref={rootRef}>
    <button className="conversation-actions__trigger" type="button" disabled={disabled} onClick={() => setOpen((current) => !current)} aria-haspopup="menu" aria-expanded={open} aria-label={t("conversationActions.menu")} title={t("conversationActions.menu")}><Icon name="more_horiz" /></button>
    {open && <div className="conversation-actions__menu" role="menu" aria-label={t("conversationActions.menu")}>
      <button type="button" role="menuitem" onClick={act(onEdit)}>{t("conversationActions.edit")}</button>
      <button type="button" role="menuitem" onClick={act(onReset)}>{t("conversationActions.reset")}</button>
      <button type="button" role="menuitem" onClick={act(onDelete)}>{t("conversationActions.delete")}</button>
    </div>}
  </div>;
}
