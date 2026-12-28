import { useEffect, useState } from "react";
import type { Agent, MessageSearchResult, Topic } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { useAuthorName } from "../../../../shared/hooks/useAuthorName";
import { AgentToken } from "../AgentToken/AgentToken";
import { ConversationActions } from "../ConversationActions/ConversationActions";
import { BrandMark } from "./BrandMark";
import "./TopicList.scss";

interface TopicListProps {
  topics: Topic[];
  agents: Agent[];
  activeId?: string;
  unreadTopicIds: Set<string>;
  onSelect: (id: string) => void;
  onSelectSearchResult: (topicId: string, messageId: string) => void;
  onCreate: () => void;
  onEdit: (id: string) => void;
  onArchive: (id: string, archived: boolean) => void;
  onReset: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSettings: () => void;
  onCollapse: () => void;
  onMobileClose?: () => void;
}

export function TopicList({ topics, agents, activeId, unreadTopicIds, onSelect, onSelectSearchResult, onCreate, onEdit, onArchive, onReset, onDelete, onOpenSettings, onCollapse, onMobileClose }: TopicListProps) {
  const { t } = useTranslation();
  const displayName = useAuthorName();
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MessageSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();
  const filteredTopics = normalizedQuery
    ? topics.filter((topic) =>
      topic.title.toLowerCase().includes(normalizedQuery)
      || topic.description.toLowerCase().includes(normalizedQuery)
      || topic.mentionKey.toLowerCase().includes(normalizedQuery))
    : topics;
  const openTopics = filteredTopics.filter((topic) => !topic.archivedAt);
  const archivedTopics = filteredTopics.filter((topic) => topic.archivedAt);
  // A search also looks among the archived ones.
  const archiveShown = archiveOpen || Boolean(normalizedQuery);

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void api.searchMessages(trimmedQuery, undefined, 20)
        .then((results) => {
          if (!cancelled) setSearchResults(results);
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery]);

  const renderTopic = (topic: Topic) => {
    const unread = topic.id !== activeId && unreadTopicIds.has(topic.id);
    const thinking = agents.filter((agent) => agent.status === "working" && agent.activeTopicId === topic.id);
    return <div key={topic.id} className={`topic-list__item${topic.id === activeId ? " topic-list__item--active" : ""}`}><button type="button" className="topic-list__item-open" onClick={() => onSelect(topic.id)} aria-current={topic.id === activeId ? "page" : undefined} aria-label={unread ? t("topicList.itemUnread", { title: topic.title }) : topic.title}>
      <span className="topic-list__item-title">{topic.title}</span>
      {thinking.slice(0, 3).map((agent) => <span key={agent.id} className="topic-list__thinking" title={t("topicList.thinking", { name: agent.name })}><AgentToken id={agent.id} name={agent.name} mood="thinking" /></span>)}
      {unread && <span className="topic-list__unread" aria-hidden="true">{t("topicList.unread")}</span>}
    </button>
      <ConversationActions topicTitle={topic.title} archived={Boolean(topic.archivedAt)} onEdit={() => onEdit(topic.id)} onArchive={(archived) => onArchive(topic.id, archived)} onReset={() => onReset(topic.id)} onDelete={() => onDelete(topic.id)} />
    </div>;
  };

  return <aside className="topic-list">
    <div className="topic-list__brand"><BrandMark /><button type="button" className="topic-list__collapse" onClick={onCollapse} aria-label={t("topicList.collapse")} title={t("topicList.collapse")}><Icon name="left_panel_close" /></button><button className="topic-list__mobile-close" onClick={onMobileClose} aria-label={t("topicList.mobileClose")}><Icon name="close" /></button></div>
    <div className="topic-list__search">
      <Icon name="search" />
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("topicList.search.placeholder")}
        aria-label={t("topicList.search.label")}
      />
      {query && <button type="button" onClick={() => setQuery("")} aria-label={t("topicList.search.clear")}><Icon name="close" /></button>}
    </div>
    <button className="topic-list__create" onClick={onCreate}><Icon name="add" />{t("topicList.create")}</button>
    <nav className="topic-list__items" aria-label={t("topicList.navigation")}>
      {openTopics.map(renderTopic)}
      {archivedTopics.length > 0 && <div className="topic-list__archive">
        <button type="button" className="topic-list__archive-toggle" aria-expanded={archiveShown} onClick={() => setArchiveOpen((current) => !current)}><Icon name="expand_more" />{t("topicList.archived")}<span className="topic-list__count">{archivedTopics.length}</span></button>
        {archiveShown && archivedTopics.map(renderTopic)}
      </div>}
      {trimmedQuery && !filteredTopics.length && trimmedQuery.length < 2 && <p className="topic-list__empty">{t("topicList.search.noResults")}</p>}
      {trimmedQuery.length >= 2 && <div className="topic-list__search-results">
        <div className="topic-list__heading topic-list__heading--sub"><span>{t("topicList.search.messagesHeading")}</span><span className="topic-list__count">{searchResults.length}</span></div>
        {searching && <p className="topic-list__empty">{t("topicList.search.searching")}</p>}
        {!searching && !searchResults.length && !filteredTopics.length && <p className="topic-list__empty">{t("topicList.search.noResults")}</p>}
        {searchResults.map(({ message, topicTitle }) => <button
          key={message.id}
          type="button"
          className="topic-list__search-item"
          onClick={() => onSelectSearchResult(message.topicId, message.id)}
        >
          <span className="topic-list__search-meta"><strong>{displayName(message)}</strong><span>{topicTitle}</span></span>
          <small>{message.body}</small>
        </button>)}
      </div>}
    </nav>
    <button className="topic-list__settings" type="button" onClick={onOpenSettings}><Icon name="settings" />{t("topicList.settings")}</button>
  </aside>;
}
