import { useState } from "react";
import type { Agent } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { AgentToken } from "../AgentToken/AgentToken";

export function InviteMenu({ guests, onInvite, onNewAgent, onCallConversation, onClose }: { guests: Agent[]; onInvite: (agentId: string) => Promise<void>; onNewAgent: () => void; onCallConversation: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [invitingId, setInvitingId] = useState<string>();
  const [failed, setFailed] = useState(false);

  const invite = async (agentId: string) => {
    setInvitingId(agentId);
    setFailed(false);
    try {
      await onInvite(agentId);
      onClose();
    } catch {
      setFailed(true);
      setInvitingId(undefined);
    }
  };

  return <>
    {guests.map((guest) => <button key={guest.id} type="button" role="menuitem" disabled={Boolean(invitingId)} onClick={() => void invite(guest.id)}>
      <span className="table-stage__menu-token"><AgentToken id={guest.id} name={guest.name} mood={guest.status === "offline" || guest.status === "away" ? "offline" : "idle"} /></span>
      <span className="table-stage__menu-name">{guest.name}</span>
    </button>)}
    {!guests.length && <p>{t("tableStage.invite.empty")}</p>}
    <button type="button" role="menuitem" onClick={onNewAgent}><Icon name="person_add" />{t("tableStage.invite.newAgent")}</button>
    <button type="button" role="menuitem" onClick={onCallConversation}><Icon name="history" />{t("tableStage.invite.conversation")}</button>
    {failed && <p role="alert">{t("participantPicker.error")}</p>}
  </>;
}
