import { useCallback, useEffect, useRef, useState } from "react";
import type { Message } from "@consilium/core";
import { prefersReducedMotion } from "../../../../shared/hooks/useMotionPreference";
import { messageExchanges, type Exchange } from "./tableMoods";

const RECENT_MS = 15_000;
const RECEIVED_MS = 1_200;
export const SPEAKING_MS = 430;

/** Turns new messages into dots that travel around the table. History and older pages stay still. */
export function useTableExchanges(messages: Message[], seatedIds: string[], ready: boolean) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [speaking, setSpeaking] = useState<string>();
  const [received, setReceived] = useState<string[]>([]);
  const knownRef = useRef<Set<string> | undefined>(undefined);
  const seatedRef = useRef(seatedIds);
  const timersRef = useRef<number[]>([]);
  seatedRef.current = seatedIds;

  const later = useCallback((action: () => void, delay: number) => { timersRef.current.push(window.setTimeout(action, delay)); }, []);
  useEffect(() => () => timersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  useEffect(() => {
    if (!ready) {
      knownRef.current = undefined;
      return;
    }
    const known = knownRef.current;
    knownRef.current = new Set(messages.map((message) => message.id));
    if (!known || document.visibilityState !== "visible" || prefersReducedMotion()) return;
    const next = messages
      .filter((message) => !known.has(message.id) && Date.now() - Date.parse(message.createdAt) < RECENT_MS)
      .flatMap((message) => messageExchanges(message, seatedRef.current))
      .slice(-6);
    if (!next.length) return;
    const speaker = next[next.length - 1].from;
    setSpeaking(speaker);
    setExchanges((current) => [...current, ...next].slice(-6));
    later(() => setSpeaking((current) => current === speaker ? undefined : current), SPEAKING_MS);
  }, [later, messages, ready]);

  const land = useCallback((exchange: Exchange) => {
    setReceived((current) => [...current, exchange.to]);
    later(() => setReceived((current) => {
      const index = current.indexOf(exchange.to);
      return index < 0 ? current : current.filter((_, position) => position !== index);
    }), RECEIVED_MS);
  }, [later]);
  const finish = useCallback((exchange: Exchange) => {
    setExchanges((current) => current.filter((candidate) => candidate.id !== exchange.id));
  }, []);

  return { exchanges, speaking, received, land, finish };
}
