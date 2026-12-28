import { useRef } from "react";
import { useTranslation } from "../../../../i18n";
import { fitPanel, PANEL_MIN, snapPanel } from "../../panelLayout";
import "./PanelResizer.scss";

const KEY_STEP = 24;

interface PanelResizerProps {
  width: number;
  max: number;
  /** The default width. */
  rest: number;
  onResize: (width: number) => void;
  onActiveChange: (active: boolean) => void;
}

/** The edge between the conversation and the right panel. */
export function PanelResizer({ width, max, rest, onResize, onActiveChange }: PanelResizerProps) {
  const { t } = useTranslation();
  const startRef = useRef<{ x: number; width: number } | undefined>(undefined);

  const stop = () => {
    if (!startRef.current) return;
    startRef.current = undefined;
    onActiveChange(false);
  };

  return <div
    className="panel-resizer"
    role="separator"
    aria-orientation="vertical"
    aria-valuenow={width}
    aria-valuemin={PANEL_MIN}
    aria-valuemax={max}
    aria-label={t("panelResizer.label")}
    title={t("panelResizer.hint")}
    tabIndex={0}
    onPointerDown={(event) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      startRef.current = { x: event.clientX, width };
    }}
    onPointerMove={(event) => {
      const start = startRef.current;
      if (!start) return;
      // The button was released where this page could not see it.
      if (event.buttons === 0) return stop();
      onActiveChange(true);
      onResize(snapPanel(start.width + start.x - event.clientX, max, rest));
    }}
    onPointerUp={stop}
    onLostPointerCapture={stop}
    onDoubleClick={() => onResize(rest)}
    onKeyDown={(event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      onResize(fitPanel(width + (event.key === "ArrowLeft" ? KEY_STEP : -KEY_STEP), max));
    }}
  />;
}
