import { useEffect, useLayoutEffect, useState } from "react";
import type { Agent } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import "./UnreadNotice.scss";

/** A listening agent receives a message at once: only a real wait is worth a line. */
const GRACE_MS = 3_000;

export function UnreadNotice({ agent, onShown, onDisconnect }: { agent: Agent; onShown: () => void; onDisconnect: (agentId: string) => void }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), GRACE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useLayoutEffect(() => { if (shown) onShown(); }, [onShown, shown]);

  if (!shown) return null;
  return <div className="unread-notice" role="status">
    <span>{t(agent.status === "working" ? "unreadNotice.working" : "unreadNotice.waiting", { name: agent.name })}</span>
    <button type="button" onClick={() => onDisconnect(agent.id)} aria-label={t("unreadNotice.disconnectLabel", { name: agent.name })}>{t("unreadNotice.disconnect")}</button>
  </div>;
}
