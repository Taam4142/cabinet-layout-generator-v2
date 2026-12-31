/**
 * Pan/zoom surface for the read-only share viewer.
 *
 * The drawing stays an <img> data URI (shared content can never execute in this
 * page — see ShareViewer). Zoom changes the image's LAID-OUT size rather than a
 * CSS scale, so the browser re-rasterises the vector at every level and stays
 * crisp; pan is a cheap translate.
 *
 * Input: wheel / trackpad = zoom at cursor · drag = pan · double-click = zoom in
 * · pinch = zoom + pan (touch) · keys + − 0 and arrows · the floating buttons.
 */
import { usePanZoom } from "./usePanZoom";
import { ZOOM_CORNER, type Size } from "./viewport";
import ZoomButtons from "./ZoomButtons";

export default function DrawingViewport({ src, content, alt }: { src: string; content: Size; alt: string }) {
  const zoom = usePanZoom(content, { everywhere: true, corner: ZOOM_CORNER });
  const { box, view, at, dragging } = zoom;
  const end = (e: React.PointerEvent) => zoom.up(e.pointerId);

  return (
    <div
      ref={box}
      tabIndex={0}
      aria-label="Drawing viewer. Scroll or pinch to zoom, drag to pan; keys + − 0 and arrows."
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        // capture keeps the drag alive outside the box; it can throw (pointer
        // already gone) — panning must still work without it
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
        zoom.down(e.pointerId, at(e));
      }}
      onPointerMove={(e) => zoom.move(e.pointerId, at(e))}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={(e) => zoom.zoomBy(2, at(e))}
      style={{
        position: "relative", flex: 1, minHeight: 0, overflow: "hidden", outline: "none",
        background: "#eef0f3", touchAction: "none", userSelect: "none",
        cursor: dragging ? "grabbing" : "grab",
      }}
    >
      {view && (
        <img
          src={src}
          alt={alt}
          draggable={false}
          style={{
            position: "absolute", left: 0, top: 0,
            width: content.w * view.scale, height: content.h * view.scale,
            transform: `translate(${view.x}px, ${view.y}px)`, transformOrigin: "0 0",
            background: "#fff", boxShadow: "0 1px 4px rgba(16,24,40,.18)",
            pointerEvents: "none", maxWidth: "none",
          }}
        />
      )}
      <ZoomButtons {...zoom} />
    </div>
  );
}
