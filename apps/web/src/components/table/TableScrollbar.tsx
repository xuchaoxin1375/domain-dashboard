import { type RefObject, useLayoutEffect, useRef, useState } from "react";

export interface TableScrollbarProps {
  /** 原始横向滚动容器（`.table-scroll`）的 ref。 */
  targetRef: RefObject<HTMLElement | null>;
  /** 代理滚动区域的可访问名称。 */
  label: string;
}

interface ScrollbarMetrics {
  scrollWidth: number;
  clientWidth: number;
}

function overflowing({ scrollWidth, clientWidth }: ScrollbarMetrics): boolean {
  return scrollWidth - clientWidth > 1;
}

/**
 * 吸底横向滚动条代理：跟随 `.table-scroll` 的横向溢出显隐并双向同步 scrollLeft。
 * 原生横向条位于整张表底部，页面滚到表格中部时不可达；代理条放在吸底表尾顶部。
 */
export function TableScrollbar({ targetRef, label }: TableScrollbarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<ScrollbarMetrics>({ scrollWidth: 0, clientWidth: 0 });
  const visible = overflowing(metrics);

  useLayoutEffect(() => {
    const target = targetRef.current;
    const track = trackRef.current;
    if (!target || !track) return;

    let frame = 0;
    const measure = () => {
      const next = { scrollWidth: target.scrollWidth, clientWidth: target.clientWidth };
      setMetrics((previous) =>
        previous.scrollWidth === next.scrollWidth && previous.clientWidth === next.clientWidth
          ? previous
          : next,
      );
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const syncTrackFromTarget = () => {
      if (Math.abs(track.scrollLeft - target.scrollLeft) >= 1) {
        track.scrollLeft = target.scrollLeft;
      }
    };
    const syncTargetFromTrack = () => {
      if (Math.abs(target.scrollLeft - track.scrollLeft) >= 1) {
        target.scrollLeft = track.scrollLeft;
      }
    };

    measure();
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(target);
    const table = target.querySelector("table");
    if (table) observer.observe(table);
    target.addEventListener("scroll", syncTrackFromTarget, { passive: true });
    track.addEventListener("scroll", syncTargetFromTrack, { passive: true });
    window.addEventListener("resize", scheduleMeasure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      target.removeEventListener("scroll", syncTrackFromTarget);
      track.removeEventListener("scroll", syncTargetFromTrack);
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [targetRef]);

  useLayoutEffect(() => {
    const target = targetRef.current;
    const track = trackRef.current;
    if (!target || !track || !visible) return;
    if (Math.abs(track.scrollLeft - target.scrollLeft) >= 1) {
      track.scrollLeft = target.scrollLeft;
    }
  }, [visible, targetRef]);

  return (
    <div className="table-scrollbar" hidden={!visible}>
      <section
        ref={trackRef}
        className="table-scrollbar-track"
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: proxy scrollbar is pointer-only; the source table region stays the keyboard scroll stop
        tabIndex={-1}
      >
        <div
          className="table-scrollbar-spacer"
          style={visible ? { width: metrics.scrollWidth } : undefined}
        />
      </section>
    </div>
  );
}
