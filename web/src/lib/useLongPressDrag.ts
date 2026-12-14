import { useRef } from "react";

// Touch and pen dragging for board cards (Pipeline, Tasks). Native
// `draggable` doesn't work on most mobile browsers; these Pointer Events
// engage only for non-mouse pointers, so the mouse path is unchanged.
//
// Long-press to start: a touch that moves right away is a scroll. Holding
// still for LONG_PRESS_MS lets preventDefault() on the next pointermove win
// against the browser's scroll. A cancelled touch drops at (-1, -1): outside
// the screen, so no drop target and the drag is cancelled.
const LONG_PRESS_MS = 260;
const CANCEL_THRESHOLD_PX = 10;

export function useLongPressDrag({ onStart, onMove, onDrop }: {
  onStart: () => void;
  onMove: (clientX: number, clientY: number) => void;
  onDrop: (clientX: number, clientY: number) => void;
}) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const active = useRef(false);

  const clear = () => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
  };

  const end = (e: React.PointerEvent, commit: boolean) => {
    if (e.pointerType === "mouse") return;
    clear();
    if (active.current) onDrop(commit ? e.clientX : -1, commit ? e.clientY : -1);
    active.current = false;
    start.current = null;
  };

  return {
    onPointerDown(e: React.PointerEvent) {
      if (e.pointerType === "mouse") return;
      start.current = { x: e.clientX, y: e.clientY };
      active.current = false;
      const pointerId = e.pointerId;
      const target = e.currentTarget;
      clear();
      timer.current = window.setTimeout(() => {
        active.current = true;
        onStart();
        try { target.setPointerCapture(pointerId); } catch { /* pointer already gone */ }
      }, LONG_PRESS_MS);
    },
    onPointerMove(e: React.PointerEvent) {
      if (e.pointerType === "mouse" || !start.current) return;
      if (!active.current) {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > CANCEL_THRESHOLD_PX) clear();
        return;
      }
      e.preventDefault();
      onMove(e.clientX, e.clientY);
    },
    onPointerUp: (e: React.PointerEvent) => end(e, true),
    onPointerCancel: (e: React.PointerEvent) => end(e, false)
  };
}
