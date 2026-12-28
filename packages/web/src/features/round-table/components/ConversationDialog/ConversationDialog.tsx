import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Agent, Conversation, ConversationToolId } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { ConversationItem } from "./ConversationItem";
import { mentionId, suggestName } from "./conversationName";
import { conversationToolNames } from "./conversationTools";
import "./ConversationDialog.scss";

interface ConversationDialogProps {
  agents: Agent[];
  topicTitle: string;
  onClose: () => void;
  onCall: (conversation: Conversation, agentId: string, name: string) => Promise<void>;
}

const searchable = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Pick a saved conversation and give it a name at the table. */
export function ConversationDialog({ agents, topicTitle, onClose, onCall }: ConversationDialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [conversations, setConversations] = useState<Conversation[]>();
  const [query, setQuery] = useState("");
  const [toolFilter, setToolFilter] = useState<ConversationToolId>();
  const [selected, setSelected] = useState<Conversation>();
  const [name, setName] = useState("");
  const [calling, setCalling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<"load" | "call" | "copy">();

  useEffect(() => {
    dialogRef.current?.showModal();
    searchRef.current?.focus();
    let current = true;
    api.conversations().then((found) => { if (current) setConversations(found); }, () => { if (current) setProblem("load"); });
    return () => { current = false; };
  }, []);

  // Those already known as agents are in the invitation menu.
  const known = new Set(agents.map((agent) => agent.conversation?.id));
  const words = searchable(query).split(/\s+/).filter(Boolean);
  const matching = conversations?.filter((conversation) => {
    const text = searchable(`${conversation.title} ${conversation.cwd} ${conversationToolNames[conversation.tool]}`);
    return !known.has(conversation.id) && words.every((word) => text.includes(word));
  });
  const visible = matching?.filter(({ tool }) => !toolFilter || tool === toolFilter);
  const tools = (Object.keys(conversationToolNames) as ConversationToolId[]).filter((tool) => conversations?.some((conversation) => conversation.tool === tool));
  const id = mentionId(name, agents, selected?.tool);
  // Consilium cannot wake it up: only the conversation itself can join.
  const invited = Boolean(selected?.inviteOnly || selected?.open);
  const invitation = t("conversationDialog.invite.phrase", { topic: topicTitle });

  const select = (conversation: Conversation) => {
    setSelected(conversation);
    setName(suggestName(conversation.title));
    setCopied(false);
    setProblem(undefined);
  };

  const copyInvitation = async () => {
    setProblem(undefined);
    try {
      await navigator.clipboard.writeText(invitation);
      setCopied(true);
    } catch {
      setProblem("copy");
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (invited) return copyInvitation();
    if (!selected || !name.trim() || calling) return;
    setCalling(true);
    setProblem(undefined);
    try {
      await onCall(selected, id, name.trim());
      dialogRef.current?.close();
    } catch {
      setProblem("call");
      setCalling(false);
    }
  };

  return <dialog
    ref={dialogRef}
    className="conversation-dialog"
    aria-labelledby="conversation-dialog-title"
    onClose={onClose}
    onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
  >
    <form className="conversation-dialog__panel" onSubmit={(event) => void submit(event)}>
      <header className="conversation-dialog__header">
        <h2 id="conversation-dialog-title">{t("conversationDialog.title")}</h2>
        <button type="button" onClick={() => dialogRef.current?.close()} aria-label={t("common.close")}><Icon name="close" /></button>
        <p>{t("conversationDialog.intro")}</p>
      </header>
      <input ref={searchRef} className="conversation-dialog__search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("conversationDialog.search")} aria-label={t("conversationDialog.search")} />
      {tools.length > 1 && <div className="conversation-dialog__filters" role="group" aria-label={t("conversationDialog.filter")}>
        {[undefined, ...tools].map((tool) => <button key={tool ?? "all"} type="button" aria-pressed={toolFilter === tool} onClick={() => setToolFilter(tool)}>
          {tool ? conversationToolNames[tool] : t("conversationDialog.allTools")}
          <small>{matching?.filter((conversation) => !tool || conversation.tool === tool).length}</small>
        </button>)}
      </div>}
      {toolFilter === "antigravity" && !invited && <p className="conversation-dialog__note">{t("conversationDialog.antigravityOnly")}</p>}
      <div className="conversation-dialog__list" role="radiogroup" aria-label={t("conversationDialog.title")} aria-busy={!conversations && !problem}>
        {visible?.map((conversation) => <ConversationItem key={conversation.id} conversation={conversation} selected={conversation.id === selected?.id} onSelect={() => select(conversation)} />)}
        {!conversations && !problem && <p>{t("conversationDialog.loading")}</p>}
        {visible?.length === 0 && <p>{t(words.length || toolFilter ? "conversationDialog.noMatch" : "conversationDialog.empty")}</p>}
      </div>
      {selected && invited && <div className="conversation-dialog__invite">
        <p>{t(selected.inviteOnly ? "conversationDialog.invite.explanation" : "conversationDialog.invite.openExplanation", { tool: conversationToolNames[selected.tool] })}</p>
        <q>{invitation}</q>
      </div>}
      {selected && !invited && <label className="conversation-dialog__name">
        <span>{t("conversationDialog.name")}</span>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} disabled={calling} required />
        <small>{t("conversationDialog.mention", { mention: `@${id}` })}</small>
      </label>}
      {problem && <p className="conversation-dialog__error" role="alert"><Icon name="error" />{t(`conversationDialog.error.${problem}`)}</p>}
      <footer className="conversation-dialog__actions">
        <button type="button" onClick={() => dialogRef.current?.close()}>{t("common.cancel")}</button>
        <button type="submit" className="conversation-dialog__submit" disabled={!selected || (!invited && !name.trim()) || calling}>
          {invited && <Icon name={copied ? "check" : "content_copy"} />}
          <span aria-live="polite">{t(!invited ? "conversationDialog.submit" : copied ? "conversationDialog.invite.copied" : "conversationDialog.invite.copy")}</span>
        </button>
      </footer>
    </form>
  </dialog>;
}
