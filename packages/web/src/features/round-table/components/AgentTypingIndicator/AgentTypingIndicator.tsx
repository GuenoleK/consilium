import { useTranslation } from "../../../../i18n";
import type { ThinkingAgent } from "../MessageList/useThinkingAgents";
import { AgentTypingIndicatorItem } from "./AgentTypingIndicatorItem";
import "./AgentTypingIndicator.scss";

export function AgentTypingIndicator({ thinking }: { thinking: ThinkingAgent[] }) {
  const { t } = useTranslation();
  return <div className="agent-typing-indicator" aria-label={t("agentTypingIndicator.label")} aria-live="polite">
    {thinking.map(({ agent, since }) => <AgentTypingIndicatorItem key={agent.id} agent={agent} since={since} />)}
  </div>;
}
