export type StageLayout = "round" | "rail" | "arc";
export interface Point { x: number; y: number; }
/** A seat with the unit vector that points away from the table. */
export interface SeatPlace extends Point { outX: number; outY: number; }

export interface StageGeometry {
  layout: StageLayout;
  width: number;
  height: number;
  center: Point;
  /** Radius of the felt, rim excluded. */
  felt: number;
  seats: SeatPlace[];
  /** Growth of the round table and its tokens. The names grow less. */
  scale: number;
}

const RIM = 9;
const ROUND_SEAT_RADIUS = 132;
const ROUND_TABLE_RADIUS = 104;
const RAIL_STEP = 62;
const ARC_RADIUS = 309;

/** Seats are given in order; in the round layout the first one is at the bottom, facing the user. */
export const tableGeometry = (layout: StageLayout, seatCount: number, width: number, growth = 1): StageGeometry => {
  const scale = layout === "round" ? growth : 1;
  if (layout === "rail") {
    const center = { x: width / 2, y: 38 + (seatCount - 1) * RAIL_STEP / 2 };
    return { layout, width, height: 76 + (seatCount - 1) * RAIL_STEP, center, felt: 21, scale,
      seats: Array.from({ length: seatCount }, (_, index) => ({ x: width / 2, y: 38 + index * RAIL_STEP, outX: 1, outY: 0 })) };
  }
  if (layout === "arc") {
    const center = { x: width / 2, y: 56 + ARC_RADIUS };
    const spread = Math.min(width / 2 - 44, 260);
    const seats = Array.from({ length: seatCount }, (_, index) => {
      const x = center.x + (seatCount < 2 ? 0 : index / (seatCount - 1) * 2 - 1) * spread;
      const y = center.y - Math.sqrt((ARC_RADIUS + 22) ** 2 - (x - center.x) ** 2);
      const distance = Math.hypot(x - center.x, y - center.y);
      return { x, y, outX: (x - center.x) / distance, outY: (y - center.y) / distance };
    });
    return { layout, width, height: 126, center, felt: ARC_RADIUS - RIM, seats, scale };
  }
  const center = { x: width / 2, y: 206 * scale };
  return { layout, width, height: Math.round(418 * scale), center, felt: ROUND_TABLE_RADIUS * scale - RIM, scale,
    seats: Array.from({ length: seatCount }, (_, index) => {
      const angle = Math.PI / 2 + index / seatCount * 2 * Math.PI;
      const outX = Math.cos(angle);
      const outY = Math.sin(angle);
      return { x: center.x + ROUND_SEAT_RADIUS * scale * outX, y: center.y + ROUND_SEAT_RADIUS * scale * outY, outX, outY };
    }) };
};

export interface SeatLabel { left: number; width: number; above: boolean; lines: 1 | 2; }

const LABEL_START = 28;
const LABEL_LINE = 18;
export const textScale = (scale: number) => 1 + (scale - 1) * .4;
const LABEL_GAP = 5;
const TOKEN_HALF = 24;

/** Room for the name around the round table, from its seat: never on the table, outside the stage, nor on a neighbour. */
export const seatLabel = ({ center, felt, seats, width, scale }: StageGeometry, place: SeatPlace, wanted: number): SeatLabel => {
  const above = place.outY < -.35;
  const start = LABEL_START * scale;
  const tokenHalf = TOKEN_HALF * scale;
  const boxFor = (lines: 1 | 2) => {
    const height = (lines + 1) * LABEL_LINE * textScale(scale);
    const top = place.y + (above ? -start - height : start);
    const middle = place.x + place.outX * 12;
    let left = Math.max(LABEL_GAP, middle - wanted / 2);
    let right = Math.min(width - LABEL_GAP, middle + wanted / 2);
    // The widest part of the table at the height of the name.
    const nearest = Math.max(top, Math.min(center.y, top + height)) - center.y;
    const edge = felt + RIM + LABEL_GAP;
    if (Math.abs(nearest) < edge && Math.abs(place.outX) > .01) {
      const half = Math.sqrt(edge ** 2 - nearest ** 2);
      if (place.outX < 0) right = Math.min(right, center.x - half);
      else left = Math.max(left, center.x + half);
    }
    return { left, right, top, bottom: top + height };
  };
  const tall = boxFor(2);
  const crowded = seats.some((seat) => seat !== place
    && seat.x + tokenHalf > tall.left && seat.x - tokenHalf < tall.right
    && seat.y + tokenHalf > tall.top && seat.y - tokenHalf < tall.bottom);
  const { left, right } = crowded ? boxFor(1) : tall;
  return { left: left - place.x, width: right - left, above, lines: crowded ? 1 : 2 };
};

const smooth = (value: number) => value * value * (3 - 2 * value);
const easeInOut = (value: number) => value < .5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;

/** Where a dot is, from one seat to another: it joins the inner rim, follows it, then enters the other token. */
export const exchangePoint = (geometry: StageGeometry, from: Point, to: Point, progress: number): Point => {
  const { center, layout } = geometry;
  if (layout !== "round") {
    const control = layout === "rail"
      ? { x: center.x - 44, y: (from.y + to.y) / 2 }
      : { x: (from.x + to.x) / 2, y: 2 * (center.y - ARC_RADIUS + 28) - (from.y + to.y) / 2 };
    const rest = 1 - progress;
    return {
      x: rest * rest * from.x + 2 * rest * progress * control.x + progress * progress * to.x,
      y: rest * rest * from.y + 2 * rest * progress * control.y + progress * progress * to.y,
    };
  }
  const start = Math.atan2(from.y - center.y, from.x - center.x);
  const end = Math.atan2(to.y - center.y, to.x - center.x);
  const turn = Math.atan2(Math.sin(end - start), Math.cos(end - start));
  const fromRadius = Math.hypot(from.x - center.x, from.y - center.y);
  const toRadius = Math.hypot(to.x - center.x, to.y - center.y);
  const inside = smooth(Math.min(1, Math.min(progress, 1 - progress) * 4.5));
  const radius = (fromRadius + (toRadius - fromRadius) * progress) * (1 - inside) + (geometry.felt - 13) * inside;
  const angle = start + turn * progress;
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
};

export interface ExchangeStep extends Point { onTable: boolean; }

/** Samples used as animation keyframes. The dots are light on the table and dark around it. */
export const exchangeSteps = (geometry: StageGeometry, from: Point, to: Point, offset: number, samples = 28): ExchangeStep[] =>
  Array.from({ length: samples + 1 }, (_, index) => {
    const progress = easeInOut(index / samples);
    const point = exchangePoint(geometry, from, to, progress);
    const row = Math.abs(1 - 2 * progress) ** 3;
    const x = point.x + offset * row;
    const onTable = geometry.layout === "rail"
      || Math.hypot(x - geometry.center.x, point.y - geometry.center.y) < geometry.felt + RIM;
    return { x, y: point.y, onTable };
  });
