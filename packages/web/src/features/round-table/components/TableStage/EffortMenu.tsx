import { useEffect, useState } from "react";
import type { Agent } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { effortName, effortsOf } from "../NewAgentDialog/efforts";

/** The reasoning levels of an agent that Consilium wakes up itself; the choice counts from its next answer. */
export function EffortMenu({ agentId, conversation, onClose }: { agentId: string; conversation: NonNullable<Agent["conversation"]>; onClose: () => void }) {
  const { t } = useTranslation();
  const [efforts, setEfforts] = useState<string[]>();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"load" | "save">();
  const { tool, model, effort = "" } = conversation;

  useEffect(() => {
    let current = true;
    api.agentTools().then((tools) => {
      if (current) setEfforts(effortsOf(tools.find((candidate) => candidate.tool === tool), model));
    }, () => { if (current) setProblem("load"); });
    return () => { current = false; };
  }, [tool, model]);

  const choose = async (id: string) => {
    setSaving(true);
    setProblem(undefined);
    try {
      await api.setAgentEffort(agentId, id || null);
      onClose();
    } catch {
      setProblem("save");
      setSaving(false);
    }
  };

  return <>
    {!efforts && !problem && <p>{t("tableStage.effort.loading")}</p>}
    {efforts?.length === 0 && <p>{t("tableStage.effort.none")}</p>}
    {efforts && efforts.length > 0 && ["", ...efforts].map((id) => <button key={id} type="button" role="menuitemradio" aria-checked={id === effort} autoFocus={id === effort} disabled={saving} onClick={() => void choose(id)}>
      <span className="table-stage__menu-name">{effortName(id, t)}</span>
      {id === effort && <Icon name="check" />}
    </button>)}
    {problem && <p role="alert">{t(`tableStage.effort.error.${problem}`)}</p>}
  </>;
}
