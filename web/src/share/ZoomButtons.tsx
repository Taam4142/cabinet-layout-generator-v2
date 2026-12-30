/** − 100% + Fit, in the corner of a drawing. */
import type { PanZoom } from "./usePanZoom";
import { ZOOM_STEP } from "./viewport";

export default function ZoomButtons({ zoomBy, fitAll, percent }: Pick<PanZoom, "zoomBy" | "fitAll" | "percent">) {
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{
        position: "absolute", right: 12, bottom: 12, display: "flex", gap: 6, alignItems: "center",
        padding: 6, background: "rgba(255,255,255,.94)", border: "1px solid #e4e7ec", borderRadius: 8,
        boxShadow: "0 1px 3px rgba(16,24,40,.12)", cursor: "default",
      }}
    >
      <button type="button" title="Zoom out (−)" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>−</button>
      <span title="Zoom, relative to the whole-drawing fit" style={{ minWidth: 48, textAlign: "center", fontSize: 13, color: "#374151", fontVariantNumeric: "tabular-nums" }}>{percent}%</span>
      <button type="button" title="Zoom in (+)" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>+</button>
      <button type="button" title="Fit the whole drawing (0)" aria-label="Fit the whole drawing" onClick={fitAll}>Fit</button>
    </div>
  );
}
