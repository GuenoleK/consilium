import { useEffect, useRef } from "react";
import { exchangeSteps, type Point, type StageGeometry } from "./tableGeometry";
import type { Exchange } from "./tableMoods";
import { SPEAKING_MS } from "./useTableExchanges";

const DURATION = 1_050;
const LAG = 50;
const dots = [0, 1, 2];

interface ExchangeTrailProps {
  exchange: Exchange;
  geometry: StageGeometry;
  from?: Point;
  to?: Point;
  onLand: (exchange: Exchange) => void;
  onFinish: (exchange: Exchange) => void;
}

/** Three dots in file, from the speaker's bubble to the other token. */
export function ExchangeTrail({ exchange, geometry, from, to, onLand, onFinish }: ExchangeTrailProps) {
  const groupRef = useRef<SVGGElement>(null);
  const routeRef = useRef({ geometry, from, to });

  useEffect(() => {
    const route = routeRef.current;
    const circles = Array.from(groupRef.current?.children || []);
    if (!route.from || !route.to || !circles.length) {
      onFinish(exchange);
      return;
    }
    const start = { x: route.from.x + (route.geometry.layout === "rail" ? 22 : 30 * route.geometry.scale), y: route.from.y - 18 * route.geometry.scale };
    const animations = circles.map((circle, index) => circle.animate(
      exchangeSteps(route.geometry, start, route.to!, (index - 1) * 7.5).map((step) => ({
        transform: `translate(${step.x.toFixed(1)}px, ${step.y.toFixed(1)}px)`,
        fill: step.onTable ? "#cfe3d8" : "#14211d",
        opacity: 1,
      })),
      { duration: DURATION, delay: SPEAKING_MS + index * LAG },
    ));
    animations[0].onfinish = () => onLand(exchange);
    animations[animations.length - 1].onfinish = () => onFinish(exchange);
    return () => animations.forEach((animation) => animation.cancel());
  }, [exchange, onFinish, onLand]);

  return <g ref={groupRef} className="table-stage__trail">{dots.map((dot) => <circle key={dot} r="2.6" />)}</g>;
}
