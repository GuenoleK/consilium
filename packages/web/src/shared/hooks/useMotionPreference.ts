import { useCallback, useState } from "react";

const storageKey = "consilium-motion";

const readCalm = () => {
  try { return window.localStorage.getItem(storageKey) === "calm"; } catch { return false; }
};
const applyCalm = (calm: boolean) => {
  if (calm) document.documentElement.dataset.motion = "calm";
  else delete document.documentElement.dataset.motion;
};

export const applyMotionPreference = () => applyCalm(readCalm());

/** True when the system or the Consilium settings ask for still pictures. */
export const prefersReducedMotion = () =>
  document.documentElement.dataset.motion === "calm" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useMotionPreference() {
  const [calm, setCalmState] = useState(readCalm);
  const setCalm = useCallback((next: boolean) => {
    setCalmState(next);
    applyCalm(next);
    try { window.localStorage.setItem(storageKey, next ? "calm" : "full"); } catch { /* The choice lasts for this page only. */ }
  }, []);
  return { calm, setCalm };
}
