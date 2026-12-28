import type { Topic } from "@consilium/core";

const comparable = (text: string) => text.normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();

/** The topic a user means: by its id, its mention key or its title, whatever the case, accents and signs. */
export const findTopic = (topics: Topic[], name: string) => {
  const exact = topics.find((topic) => topic.id === name || topic.mentionKey === name.replace(/^#/, "").toLowerCase());
  if (exact) return exact;
  const wanted = comparable(name);
  if (!wanted) return undefined;
  const matching = topics.filter((topic) => comparable(topic.title) === wanted);
  return matching.find((topic) => !topic.archivedAt) ?? matching[0];
};
