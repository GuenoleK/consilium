import type { Agent, ConversationToolId } from "@consilium/core";

const reservedIds = ["human", "system", "vous", "tous", "all"];
const nameLength = 28;

/** A title is often a whole sentence: keep its first words. */
export const suggestName = (title: string) => {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length <= nameLength) return clean;
  const words = clean.slice(0, nameLength + 1);
  return words.slice(0, words.lastIndexOf(" ") > 8 ? words.lastIndexOf(" ") : nameLength).trim();
};

/** The name to write after @, free of any other agent's. */
export const mentionId = (name: string, agents: Pick<Agent, "id">[], tool: ConversationToolId = "claude") => {
  const base = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 29).replace(/-+$/, "") || tool;
  const used = new Set([...reservedIds, ...agents.map(({ id }) => id)]);
  let id = base;
  for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
  return id;
};
