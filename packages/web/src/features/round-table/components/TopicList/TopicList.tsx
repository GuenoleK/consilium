import { useEffect, useState } from "react";
import type { MessageSearchResult, Topic } from "@consilium/core";
import { api } from "../../../../core/api";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import { useAuthorName } from "../../../../shared/hooks/useAuthorName";
import "./TopicList.scss";

interface TopicListProps {
  topics: Topic[];
  activeId?: string;
  unreadTopicIds: Set<string>;
  onSelect: (id: string) => void;
  onSelectSearchResult: (topicId: string, messageId: string) => void;
  onCreate: () => void;
  onMobileClose?: () => void;
}

export function TopicList({ topics, activeId, unreadTopicIds, onSelect, onSelectSearchResult, onCreate, onMobileClose }: TopicListProps) {
  const { t } = useTranslation();
  const displayName = useAuthorName();
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MessageSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();
  const filteredTopics = normalizedQuery
    ? topics.filter((topic) =>
      topic.title.toLowerCase().includes(normalizedQuery)
      || topic.description.toLowerCase().includes(normalizedQuery)
      || topic.mentionKey.toLowerCase().includes(normalizedQuery))
    : topics;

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

  return <aside className="topic-list">
    <div className="topic-list__brand"><span className="topic-list__crest">C</span><div><strong>Consilium</strong><small>{t("topicList.brand.tagline")}</small></div><button className="topic-list__mobile-close" onClick={onMobileClose} aria-label={t("topicList.mobileClose")}><Icon name="close" /></button></div>
    <button className="topic-list__create" onClick={onCreate}><Icon name="add" />{t("topicList.create")}</button>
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
    <div className="topic-list__heading"><span>{t("topicList.heading")}</span><span className="topic-list__count">{filteredTopics.length}</span></div>
    <nav className="topic-list__items" aria-label={t("topicList.navigation")}>
      {filteredTopics.map((topic) => {
        const unread = unreadTopicIds.has(topic.id);
        return <button key={topic.id} className={`topic-list__item${topic.id === activeId ? " topic-list__item--active" : ""}`} onClick={() => onSelect(topic.id)} aria-label={unread ? t("topicList.itemUnread", { title: topic.title }) : topic.title}>
          <span className="topic-list__item-icon"><Icon name="forum" filled={topic.id === activeId} /></span>
          <span className="topic-list__item-copy"><strong>{topic.title}</strong><small>{t("common.messageCount", { count: topic.messageCount })}</small></span>
          {unread && <span className="topic-list__unread" aria-hidden="true" />}
        </button>;
      })}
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
  </aside>;
}
