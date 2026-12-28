import type { Message } from "@consilium/core";

type Attachment = Message["attachments"][number];
export type CreationKind = "page" | "image" | "video";

/** What the panel can open. Everything else stays a file to download. */
export const creationKind = ({ mediaType, name }: Pick<Attachment, "mediaType" | "name">): CreationKind | undefined => {
  if (mediaType.startsWith("image/")) return "image";
  if (mediaType.startsWith("video/")) return "video";
  return mediaType.startsWith("text/html") || /\.html?$/i.test(name) ? "page" : undefined;
};

export const creationsOf = (message: Message) => message.attachments.filter(creationKind);

/** "accueil-poterie.html" reads as "Accueil poterie". */
export const creationTitle = (name: string) => {
  const words = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || name;
  return words.charAt(0).toUpperCase() + words.slice(1);
};
