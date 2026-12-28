export const PANEL_DEFAULT = 400;
/** A creation needs more room than the table: about as much as the conversation. */
export const creationDefault = (windowWidth: number) => Math.round(Math.max(520, windowWidth * .46));
export const PANEL_MIN = 340;
const TOPICS_WIDTH = 256;
/** The conversation is still comfortable at this width, in its narrow form. */
const CONVERSATION_MIN = 380;
const SNAP = 14;

const PANEL_PADDING = 16;
const DETAILS_WIDTH = 480;
const TABLE_WIDTH = 384;
const TABLE_HEIGHT = 418;
const TABLE_LIMIT = 2.4;
/** Part of the window the table may take in height: with the tasks below it, then beside it. */
const SHARE_ABOVE = .6;
const SHARE_BESIDE = .85;

export const panelMax = (windowWidth: number, topicsHidden: boolean) =>
  Math.max(PANEL_DEFAULT, windowWidth - CONVERSATION_MIN - (topicsHidden ? 0 : TOPICS_WIDTH));

export const fitPanel = (width: number, max: number) => Math.round(Math.max(PANEL_MIN, Math.min(max, width)));

/** While dragging, the default width holds the edge a little. */
export const snapPanel = (width: number, max: number, rest: number) => fitPanel(Math.abs(width - rest) < SNAP ? rest : width, max);

export interface TableSize { width: number; scale: number; }

const tableSize = (room: number, height: number): TableSize => {
  const scale = Math.max(1, Math.min(TABLE_LIMIT, room / TABLE_WIDTH, height / TABLE_HEIGHT));
  return { width: Math.min(room, Math.round(TABLE_WIDTH * scale)), scale };
};

/** The table grows with its panel. The tasks move beside it as soon as it loses nothing by it. */
export const panelContent = (panelWidth: number, windowHeight: number): { table: TableSize; beside: boolean } => {
  const room = panelWidth - PANEL_PADDING;
  const above = tableSize(room, windowHeight * SHARE_ABOVE);
  if (room - DETAILS_WIDTH < above.width) return { table: above, beside: false };
  return { table: tableSize(room - DETAILS_WIDTH, windowHeight * SHARE_BESIDE), beside: true };
};
