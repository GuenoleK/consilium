import { useEffect, useState, useSyncExternalStore } from "react";
import { creationDefault, fitPanel, PANEL_DEFAULT, panelContent, panelMax } from "../panelLayout";

const STORAGE_KEYS = { table: "consilium.panel-width", creation: "consilium.creation-width" };

const readWidth = (key: string) => {
  try { return Number(window.localStorage.getItem(key)) || undefined; } catch { return undefined; }
};
const watchWindow = (notify: () => void) => {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
};

/** The width chosen for the right panel, kept from one visit to the next and fitted to the window. The table and the creations each have their own. */
export function usePanelWidth(content: keyof typeof STORAGE_KEYS, topicsHidden: boolean) {
  const key = STORAGE_KEYS[content];
  const [wanted, setWidth] = useState(() => readWidth(key));
  const [resizing, setResizing] = useState(false);
  const windowWidth = useSyncExternalStore(watchWindow, () => window.innerWidth);
  const windowHeight = useSyncExternalStore(watchWindow, () => window.innerHeight);
  const max = panelMax(windowWidth, topicsHidden);
  const rest = fitPanel(content === "table" ? PANEL_DEFAULT : creationDefault(windowWidth), max);
  const width = fitPanel(wanted ?? rest, max);

  useEffect(() => {
    if (resizing || !wanted) return;
    try { window.localStorage.setItem(key, String(wanted)); } catch { /* The choice lasts for this page only. */ }
  }, [key, resizing, wanted]);

  return { width, max, rest, ...panelContent(width, windowHeight), setWidth, resizing, setResizing };
}
