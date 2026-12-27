import type { Conversation } from "@consilium/core";

const segments = (path: string) => path.split(/[\\/]/).filter(Boolean);
/** Windows takes the same folder in any case, and tools do not agree on the one of its drive. */
const keyOf = (path: string) => /^[a-z]:/i.test(path) ? segments(path).join("/").toLowerCase() : path;

/** The folders of these conversations, in their order; those with the same name also show the one that holds them. */
export const knownFolders = (conversations: Pick<Conversation, "cwd">[]) => {
  const paths = [...new Map([...conversations].reverse().map(({ cwd }) => [keyOf(cwd), cwd])).values()].reverse();
  const names = paths.map((path) => segments(path).at(-1) ?? path);
  return paths.map((path, index) => ({
    path,
    label: names.filter((name) => name === names[index]).length > 1 ? segments(path).slice(-2).join("/") : names[index],
  }));
};
