import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { clampPopoverWidth, type PopoverWidthConfig } from "../lib/popover-width.js";

export function PopoverResizeHandle({
  config,
  width,
  onPreview,
  onCommit,
  onReset,
}: {
  config: PopoverWidthConfig;
  width: number;
  onPreview: (width: number) => void;
  onCommit: (width: number) => void;
  onReset: () => void;
}) {
  const drag = useRef<{ x: number; start: number; current: number } | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    document.body.classList.add("popover-resizing");
    const stop = () => {
      if (drag.current) onPreview(drag.current.start);
      drag.current = null;
      setActive(false);
    };
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.body.classList.remove("popover-resizing");
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, onPreview]);

  function onPointerDown(event: PointerEvent<HTMLSpanElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, start: width, current: width };
    setActive(true);
  }

  function onPointerMove(event: PointerEvent<HTMLSpanElement>) {
    if (!drag.current) return;
    const next = clampPopoverWidth(drag.current.start + event.clientX - drag.current.x, config);
    drag.current.current = next;
    onPreview(next);
  }

  function onPointerUp() {
    if (!drag.current) return;
    const finalWidth = drag.current.current;
    drag.current = null;
    setActive(false);
    onCommit(finalWidth);
  }

  function onPointerCancel() {
    if (!drag.current) return;
    onPreview(drag.current.start);
    drag.current = null;
    setActive(false);
  }

  function onLostPointerCapture() {
    if (!drag.current) return;
    onPreview(drag.current.start);
    drag.current = null;
    setActive(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    if (event.key === "Escape" && drag.current) {
      event.preventDefault();
      onPreview(drag.current.start);
      drag.current = null;
      setActive(false);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      onReset();
      return;
    }
    const step = event.shiftKey ? 32 : 8;
    let next = width;
    if (event.key === "ArrowLeft") next -= step;
    else if (event.key === "ArrowRight") next += step;
    else if (event.key === "Home") next = config.minWidth;
    else if (event.key === "End") next = config.maxWidth;
    else return;
    event.preventDefault();
    onCommit(clampPopoverWidth(next, config));
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: the handle is an interactive separator, not a thematic break
    <span
      className="popover-resize-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label={config.label}
      aria-valuemin={config.minWidth}
      aria-valuemax={config.maxWidth}
      aria-valuenow={width}
      tabIndex={0}
      data-active={active || undefined}
      title="拖动调整筛选面板宽度；双击恢复默认；方向键 8px，Shift 32px，Home 最小，End 最大，Enter 恢复"
      onDoubleClick={onReset}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onKeyDown={onKeyDown}
    />
  );
}
