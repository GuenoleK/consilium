import { agentIdentity, tokenPath } from "./agentIdentity";
import "./AgentToken.scss";

/** What the three dots say: a wave, a passing light, a small face, one single dot, or nothing. */
export type TokenMood = "idle" | "thinking" | "working" | "waiting" | "received" | "done" | "offline";

const dots = [0, 1, 2];

export function AgentToken({ id, name, mood = "idle" }: { id: string; name: string; mood?: TokenMood }) {
  const { shape, color } = agentIdentity(id);
  return <svg className={`agent-token agent-token--${mood}`} viewBox="-24 -24 48 48" aria-hidden="true">
    <path className="agent-token__shape" d={tokenPath(shape)} fill={color} />
    <text className="agent-token__initials" y="5" textAnchor="middle">{name.slice(0, 2)}</text>
    <g className="agent-token__dots">
      {dots.map((dot) => <g key={dot} className="agent-token__slot"><circle className="agent-token__dot" r="2.3" /></g>)}
    </g>
  </svg>;
}
