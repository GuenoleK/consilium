import type { AgentTool } from "@consilium/core";
import type { Translate } from "../../../../i18n";

const names = ["low", "medium", "high", "xhigh", "max", "ultra"] as const;

/** An empty level is the one the tool chooses. A level unknown here keeps the name its tool gives it. */
export const effortName = (id: string, t: Translate) => {
  const known = names.find((name) => name === id);
  return known ? t(`reasoning.${known}`) : id || t("reasoning.default");
};

/** The levels of this model, or of the default one. */
export const effortsOf = (tool: AgentTool | undefined, model?: string) =>
  (tool?.models.find(({ id }) => id === model) ?? tool)?.efforts ?? [];
