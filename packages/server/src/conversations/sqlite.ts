import { existsSync } from "node:fs";

/** Reads the index that a tool keeps of its conversations, without ever writing in it. */
export const readRows = async (path: string, query: string) => {
  if (!existsSync(path)) return [];
  const { DatabaseSync } = await import("node:sqlite");
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    return database.prepare(query).all() as Array<Record<string, unknown>>;
  } finally {
    database.close();
  }
};

export const textOf = (value: unknown) => typeof value === "string" ? value : "";
