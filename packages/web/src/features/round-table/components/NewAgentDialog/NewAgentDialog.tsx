import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Agent, AgentTool } from "@consilium/core";
import { api, ApiError } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { Select } from "../../../../shared/components/Select/Select";
import { mentionId } from "../ConversationDialog/conversationName";
import { conversationToolNames } from "../ConversationDialog/conversationTools";
import { knownFolders } from "./knownFolders";
import "./NewAgentDialog.scss";

export interface NewAgent { tool: AgentTool["tool"]; cwd: string; model?: string; effort?: string; agentId: string; name: string }

interface NewAgentDialogProps {
  agents: Agent[];
  onClose: () => void;
  onCreate: (agent: NewAgent) => Promise<void>;
}

const OTHER_FOLDER = "";
const DEFAULT_MODEL = "";
const DEFAULT_EFFORT = "";
const effortNames = ["low", "medium", "high", "xhigh", "max", "ultra"] as const;
/** The most recent ones: any other can be typed. */
const FOLDER_LIMIT = 15;

/** Create an agent with a conversation of its own, in the tool and the folder of the user's choice. */
export function NewAgentDialog({ agents, onClose, onCreate }: NewAgentDialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tools, setTools] = useState<AgentTool[]>();
  const [toolId, setToolId] = useState<AgentTool["tool"]>();
  const [folders, setFolders] = useState<ReturnType<typeof knownFolders>>();
  const [folder, setFolder] = useState(OTHER_FOLDER);
  const [otherFolder, setOtherFolder] = useState("");
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [effort, setEffort] = useState(DEFAULT_EFFORT);
  const [picking, setPicking] = useState(false);
  const [customName, setCustomName] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState<"load" | "folder" | "picker" | "create">();

  useEffect(() => {
    dialogRef.current?.showModal();
    let current = true;
    api.agentTools().then((found) => {
      if (!current) return;
      setTools(found);
      setToolId(found[0]?.tool);
    }, () => { if (current) setProblem("load"); });
    // Without them, the folder can still be typed.
    void api.conversations().catch(() => []).then((conversations) => {
      if (!current) return;
      const found = knownFolders([...agents.flatMap(({ conversation }) => conversation ?? []), ...conversations]).slice(0, FOLDER_LIMIT);
      setFolders(found);
      setFolder(found[0]?.path ?? OTHER_FOLDER);
    });
    return () => { current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tool = tools?.find((candidate) => candidate.tool === toolId);
  const efforts = (tool?.models.find(({ id }) => id === model) ?? tool)?.efforts ?? [];
  const name = customName ?? (tool ? conversationToolNames[tool.tool] : "");
  const id = mentionId(name, agents, tool?.tool);
  // Windows copies a path between quotes.
  const cwd = folder || otherFolder.trim().replace(/^"(.*)"$/, "$1");
  const ready = Boolean(tool && !picking && folders && cwd && name.trim());

  const chooseTool = (id: AgentTool["tool"]) => {
    setToolId(id);
    setModel(DEFAULT_MODEL);
    setEffort(DEFAULT_EFFORT);
  };

  const chooseModel = (id: string) => {
    setModel(id);
    const offered = (tool?.models.find((candidate) => candidate.id === id) ?? tool)?.efforts;
    if (!offered?.includes(effort)) setEffort(DEFAULT_EFFORT);
  };

  /** The window of the system, opened by Consilium: a browser never tells the path of a folder. */
  const pickFolder = async () => {
    setPicking(true);
    setProblem(undefined);
    try {
      const { path } = await api.pickFolder();
      if (path) {
        setFolders((current = []) => knownFolders([{ cwd: path }, ...current.map((known) => ({ cwd: known.path }))]));
        setFolder(path);
      }
    } catch {
      setFolder(OTHER_FOLDER);
      setProblem("picker");
    } finally {
      setPicking(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!tool || !ready || creating) return;
    setCreating(true);
    setProblem(undefined);
    try {
      await onCreate({ tool: tool.tool, cwd, model: model || undefined, effort: effort || undefined, agentId: id, name: name.trim() });
      dialogRef.current?.close();
    } catch (error) {
      setProblem(error instanceof ApiError && error.status === 422 ? "folder" : "create");
      setCreating(false);
    }
  };

  return <dialog
    ref={dialogRef}
    className="new-agent-dialog"
    aria-labelledby="new-agent-dialog-title"
    onClose={onClose}
    onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
  >
    <form className="new-agent-dialog__panel" onSubmit={(event) => void submit(event)}>
      <header className="new-agent-dialog__header">
        <h2 id="new-agent-dialog-title">{t("newAgentDialog.title")}</h2>
        <button type="button" onClick={() => dialogRef.current?.close()} aria-label={t("common.close")}><Icon name="close" /></button>
        <p>{t("newAgentDialog.intro")}</p>
      </header>

      {!tools && !problem && <p className="new-agent-dialog__empty">{t("newAgentDialog.loading")}</p>}
      {tools?.length === 0 && <p className="new-agent-dialog__empty">{t("newAgentDialog.noTool")}</p>}
      {tool && <>
        <fieldset className="new-agent-dialog__tools" disabled={creating}>
          <legend>{t("newAgentDialog.tool")}</legend>
          {tools?.map((candidate) => <label key={candidate.tool}>
            <input type="radio" name="tool" checked={candidate === tool} onChange={() => chooseTool(candidate.tool)} />
            <span>{conversationToolNames[candidate.tool]}</span>
          </label>)}
        </fieldset>

        <div className="new-agent-dialog__field">
          <span id="new-agent-dialog-folder">{t("newAgentDialog.folder.label")}</span>
          {!folders && <small>{t("newAgentDialog.folder.loading")}</small>}
          {folders && <div className="new-agent-dialog__folder">
            {folders.length > 0 && <Select
            value={folder}
            options={[...folders.map(({ path, label }) => ({ value: path, label })), { value: OTHER_FOLDER, label: t("newAgentDialog.folder.another") }]}
            onChange={setFolder}
            disabled={creating || picking}
            labelledBy="new-agent-dialog-folder"
          />}
            <button type="button" onClick={() => void pickFolder()} disabled={creating || picking}><Icon name="folder_open" />{t("newAgentDialog.folder.browse")}</button>
          </div>}
          {picking && <small role="status">{t("newAgentDialog.folder.picking")}</small>}
          {folders && !folder && <input value={otherFolder} onChange={(event) => setOtherFolder(event.target.value)} placeholder={t("newAgentDialog.folder.placeholder")} aria-label={t("newAgentDialog.folder.path")} maxLength={1000} spellCheck={false} disabled={creating} required />}
          {folder && <small className="new-agent-dialog__path">{folder}</small>}
        </div>

        <div className="new-agent-dialog__field">
          <span id="new-agent-dialog-model">{t("newAgentDialog.model.label")}</span>
          {tool.models.length > 0
            ? <Select
              value={model}
              options={[{ value: DEFAULT_MODEL, label: t("newAgentDialog.model.default") }, ...tool.models.map((candidate) => ({ value: candidate.id, label: candidate.name }))]}
              onChange={chooseModel}
              disabled={creating}
              labelledBy="new-agent-dialog-model"
            />
            : <small>{t("newAgentDialog.model.defaultOnly", { tool: conversationToolNames[tool.tool] })}</small>}
        </div>

        {efforts.length > 0 && <div className="new-agent-dialog__field">
          <span id="new-agent-dialog-effort">{t("newAgentDialog.effort.label")}</span>
          <Select
            value={effort}
            options={[{ value: DEFAULT_EFFORT, label: t("newAgentDialog.effort.default") }, ...efforts.map((id) => {
              const known = effortNames.find((name) => name === id);
              return { value: id, label: known ? t(`newAgentDialog.effort.${known}`) : id };
            })]}
            onChange={setEffort}
            disabled={creating}
            labelledBy="new-agent-dialog-effort"
          />
        </div>}

        <label className="new-agent-dialog__field">
          <span>{t("newAgentDialog.name")}</span>
          <input value={name} onChange={(event) => setCustomName(event.target.value)} maxLength={80} disabled={creating} required />
          <small>{t("newAgentDialog.mention", { mention: `@${id}`, tool: conversationToolNames[tool.tool] })}</small>
        </label>
      </>}

      {problem && <p className="new-agent-dialog__error" role="alert"><Icon name="error" />{t(`newAgentDialog.error.${problem}`)}</p>}
      <footer className="new-agent-dialog__actions">
        <button type="button" onClick={() => dialogRef.current?.close()}>{t("common.cancel")}</button>
        <button type="submit" className="new-agent-dialog__submit" disabled={!ready || creating}>{t("newAgentDialog.submit")}</button>
      </footer>
    </form>
  </dialog>;
}
