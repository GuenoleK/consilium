import type { Agent } from "@consilium/core";
import { useTranslation } from "../../../../../../i18n";
import { Icon } from "../../../../../../shared/components/Icon/Icon";
import { AgentToken } from "../../../AgentToken/AgentToken";
import "./MentionSuggestions.scss";

export type MentionSuggestion =
  | { kind: "all"; id: "all" }
  | { kind: "agent"; id: string; agent: Agent };

interface MentionSuggestionsProps {
  suggestions: MentionSuggestion[];
  activeIndex: number;
  onSelect: (suggestion: MentionSuggestion) => void;
}

export function MentionSuggestions({ suggestions, activeIndex, onSelect }: MentionSuggestionsProps) {
  const { t } = useTranslation();
  return <div id="mention-suggestions" className="mention-suggestions" role="listbox" aria-label={t("mentionSuggestions.label")}>
    <span className="mention-suggestions__label">{t("mentionSuggestions.heading")}</span>
    {suggestions.map((suggestion, index) => <button
      id={`mention-option-${suggestion.id}`}
      className={`mention-suggestions__item${index === activeIndex ? " mention-suggestions__item--active" : ""}`}
      key={suggestion.id}
      type="button"
      role="option"
      aria-selected={index === activeIndex}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onSelect(suggestion)}
    >
      {suggestion.kind === "all" ? <>
        <span className="mention-suggestions__avatar mention-suggestions__avatar--all"><Icon name="group" /></span>
        <span className="mention-suggestions__identity"><strong>{t("mentionSuggestions.all.name")}</strong><small>@all · {t("mentionSuggestions.all.description")}</small></span>
      </> : <>
        <span className="mention-suggestions__avatar mention-suggestions__avatar--agent"><AgentToken id={suggestion.agent.id} name={suggestion.agent.name} /></span>
        <span className="mention-suggestions__identity"><strong>{suggestion.agent.name}</strong><small>@{suggestion.agent.id} · {suggestion.agent.model || t("common.unknownModel")}</small></span>
      </>}
    </button>)}
  </div>;
}
