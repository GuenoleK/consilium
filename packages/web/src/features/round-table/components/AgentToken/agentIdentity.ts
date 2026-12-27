/** An agent keeps the same shape and colour everywhere, derived from its id alone. */
export type TokenShape = "circle" | "trefoil" | "clover" | "blossom" | "flower" | "triangle" | "square" | "pentagon" | "hexagon";
export interface AgentIdentity { shape: TokenShape; color: string; }

export const HUMAN_ID = "human";

/** The shapes and colours of the known agents below are not given to anyone else. */
const colors = ["#c7b2f0", "#f3a9c8", "#e0b98c", "#7fcfc4", "#b4c2d6"];
const shapes: TokenShape[] = ["square", "flower", "pentagon", "trefoil", "blossom"];
const known: Record<string, AgentIdentity> = {
  [HUMAN_ID]: { shape: "circle", color: "#f0c043" },
  claude: { shape: "clover", color: "#f2a48d" },
  codex: { shape: "hexagon", color: "#8fc1ec" },
  gemini: { shape: "triangle", color: "#b9d77e" },
};

const hash = (value: string) => {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  return result >>> 0;
};

export const agentIdentity = (id: string): AgentIdentity => {
  const key = id.toLowerCase();
  if (Object.hasOwn(known, key)) return known[key];
  const value = hash(key);
  return { shape: shapes[value % shapes.length], color: colors[Math.floor(value / shapes.length) % colors.length] };
};

const petals: Partial<Record<TokenShape, number>> = { trefoil: 3, clover: 4, blossom: 5, flower: 6 };
const polygons: Partial<Record<TokenShape, { sides: number; inner: number; corner: number }>> = {
  triangle: { sides: 3, inner: 12.6, corner: 21 },
  square: { sides: 4, inner: 16.6, corner: 21.4 },
  pentagon: { sides: 5, inner: 17, corner: 20.6 },
  hexagon: { sides: 6, inner: 17.8, corner: 20.8 },
};

const radiusAt = (shape: TokenShape, angle: number) => {
  const petalCount = petals[shape];
  if (petalCount) return 12.6 + 7 * Math.abs(Math.cos(petalCount / 2 * (angle - Math.PI / 4))) ** 0.8;
  const polygon = polygons[shape];
  if (!polygon) return 19;
  const step = 2 * Math.PI / polygon.sides;
  const offset = polygon.sides === 4 ? Math.PI / 4 : Math.PI / 2;
  const local = (((angle + offset) % step) + step) % step - step / 2;
  return ((polygon.inner / Math.cos(local)) ** -9 + polygon.corner ** -9) ** (-1 / 9);
};

const paths = new Map<TokenShape, string>();

/** Outline of a token, centred on 0,0, about 40 units wide. */
export const tokenPath = (shape: TokenShape) => {
  const cached = paths.get(shape);
  if (cached) return cached;
  const points = Array.from({ length: 72 }, (_, index) => {
    const angle = index / 72 * 2 * Math.PI;
    const radius = radiusAt(shape, angle);
    return `${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`;
  });
  const path = `M${points.join("L")}Z`;
  paths.set(shape, path);
  return path;
};
