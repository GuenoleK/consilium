import type { Agent } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { AgentToken } from "../AgentToken/AgentToken";
import { ElapsedTime } from "../TableStage/ElapsedTime";
import { ThinkingDots } from "./ThinkingDots";

/** Same layout as a message, so that the answer appears exactly where the dots are. */
export function AgentTypingIndicatorItem({ agent, since }: { agent: Agent; since: number }) {
  const { t } = useTranslation();
  return <article className="message-list__message agent-typing-indicator__item">
    <div className="message-list__avatar"><AgentToken id={agent.id} name={agent.name} /></div>
    <div className="message-list__content">
      <header><strong>{agent.name}</strong><span>{t("agentTypingIndicator.since")} <ElapsedTime since={since} /></span></header>
      <ThinkingDots />
    </div>
  </article>;
}
