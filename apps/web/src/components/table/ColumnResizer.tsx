import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

export interface ColumnResizerProps {
  label: string;
  width: number;
  min: number;
  max: number;
  defaultWidth: number;
  onChange: (width: number) => void;
  /** 双击分隔线按当前页内容自适应该列；省略时双击回退为恢复默认宽度。 */
  onAutoFit?: () => void;
  /** 最后一个数据列不画常驻分隔线，但保留拖动热区和悬停提示。 */
  isLast?: boolean;
}

export function ColumnResizer({
  label,
  width,
  min,
  max,
  defaultWidth,
  onChange,
  onAutoFit,
  isLast,
}: ColumnResizerProps) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    document.body.classList.add("col-resizing");
    const stop = () => {
      drag.current = null;
      setActive(false);
    };
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.body.classList.remove("col-resizing");
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);

  function onPointerDown(event: PointerEvent<HTMLSpanElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width };
    setActive(true);
  }

  function onPointerMove(event: PointerEvent<HTMLSpanElement>) {
    if (!drag.current) return;
    onChange(drag.current.width + event.clientX - drag.current.x);
  }

  function onPointerUp() {
    if (!drag.current) return;
    drag.current = null;
    setActive(false);
  }

  function onPointerCancel() {
    if (!drag.current) return;
    onChange(drag.current.width);
    drag.current = null;
    setActive(false);
  }

  function onLostPointerCapture() {
    if (!drag.current) return;
    onChange(drag.current.width);
    drag.current = null;
    setActive(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    if (event.key === "Escape" && drag.current) {
      event.preventDefault();
      onChange(drag.current.width);
      drag.current = null;
      setActive(false);
      return;
    }
    const step = event.shiftKey ? 32 : 8;
    let next = width;
    if (event.key === "ArrowLeft") next -= step;
    else if (event.key === "ArrowRight") next += step;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    else if (event.key === "Enter") next = defaultWidth;
    else return;
    event.preventDefault();
    onChange(next);
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: the handle is an interactive separator, not a thematic break
    <span
      className={isLast ? "col-resizer is-last" : "col-resizer"}
      role="separator"
      aria-orientation="vertical"
      aria-label={`调整${label}列宽`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      data-active={active || undefined}
      title={
        onAutoFit
          ? "拖动调整列宽；双击按当前页内容自适应；方向键 8px，Shift 32px，Home 最小，End 最大，Enter 恢复默认"
          : "拖动调整列宽；双击恢复默认；方向键 8px，Shift 32px，Home 最小，End 最大，Enter 恢复默认"
      }
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (onAutoFit) onAutoFit();
        else onChange(defaultWidth);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onKeyDown={onKeyDown}
    />
  );
}
