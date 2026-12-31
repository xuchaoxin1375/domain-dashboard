import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  computePageScrollbarThumb,
  type PageScrollbarThumb,
  scrollTopForThumbCenter,
  scrollTopFromThumbDrag,
} from "../lib/page-scrollbar.js";

interface Metrics {
  scrollHeight: number;
  clientHeight: number;
  trackHeight: number;
}

interface DragState {
  pointerId: number;
  startY: number;
  startScrollTop: number;
  maxScroll: number;
  maxOffset: number;
}

const EMPTY_THUMB: PageScrollbarThumb = {
  visible: false,
  thumbHeight: 0,
  maxOffset: 0,
  offset: 0,
  maxScroll: 0,
};

function readScrollTop(): number {
  return window.scrollY || document.documentElement.scrollTop || 0;
}

/**
 * 页面右沿纵向滚动条（仿飞书在线表格）：隐藏原生根滚动条，改为常驻的圆角细滑块，
 * 指针拖动/点击轨道直接写 window.scrollTop，窗口滚动以 rAF 合并更新滑块位移。
 * 仅在页面可滚动时显示；滚轮、触控板、键盘与触屏滚动仍由原生页面滚动处理。
 */
export function PageScrollbar() {
  const trackRef = useRef<HTMLElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<Metrics>({ scrollHeight: 0, clientHeight: 0, trackHeight: 0 });
  const thumbStateRef = useRef<PageScrollbarThumb>(EMPTY_THUMB);
  const dragRef = useRef<DragState | null>(null);
  const frameRef = useRef(0);
  const [visible, setVisible] = useState(false);

  const applyThumb = useCallback(() => {
    const thumb = thumbRef.current;
    if (!thumb) return;
    const metrics = metricsRef.current;
    const state = computePageScrollbarThumb({
      scrollHeight: metrics.scrollHeight,
      clientHeight: metrics.clientHeight,
      trackHeight: metrics.trackHeight,
      scrollTop: readScrollTop(),
    });
    thumbStateRef.current = state;
    if (!state.visible) return;
    thumb.style.height = `${state.thumbHeight}px`;
    thumb.style.transform = `translate3d(0, ${state.offset}px, 0)`;
  }, []);

  const measure = useCallback(() => {
    const root = document.documentElement;
    const track = trackRef.current;
    const scrollHeight = root.scrollHeight;
    const clientHeight = window.innerHeight;
    const trackHeight = track && track.clientHeight > 0 ? track.clientHeight : clientHeight;
    metricsRef.current = { scrollHeight, clientHeight, trackHeight };
    setVisible(scrollHeight - clientHeight > 1);
    applyThumb();
  }, [applyThumb]);

  const scheduleSync = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      applyThumb();
    });
  }, [applyThumb]);

  useLayoutEffect(() => {
    let measureFrame = 0;
    const scheduleMeasure = () => {
      cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(measure);
    };

    measure();
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleMeasure);
    return () => {
      cancelAnimationFrame(measureFrame);
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
      observer.disconnect();
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [measure, scheduleSync]);

  useLayoutEffect(() => {
    if (!visible) return;
    const track = trackRef.current;
    if (track && track.clientHeight > 0) {
      metricsRef.current = { ...metricsRef.current, trackHeight: track.clientHeight };
      applyThumb();
    }
  }, [applyThumb, visible]);

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    const metrics = metricsRef.current;
    const state = computePageScrollbarThumb({
      scrollHeight: metrics.scrollHeight,
      clientHeight: metrics.clientHeight,
      trackHeight: metrics.trackHeight,
      scrollTop: readScrollTop(),
    });
    if (!state.visible || state.maxOffset <= 0) return;
    const rect = track.getBoundingClientRect();
    const pointerY = event.clientY - rect.top;
    const onThumb = pointerY >= state.offset && pointerY <= state.offset + state.thumbHeight;
    let startScrollTop = readScrollTop();
    if (!onThumb) {
      startScrollTop = scrollTopForThumbCenter({
        pointerY,
        thumbHeight: state.thumbHeight,
        maxScroll: state.maxScroll,
        maxOffset: state.maxOffset,
      });
      window.scrollTo(0, startScrollTop);
      applyThumb();
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop,
      maxScroll: state.maxScroll,
      maxOffset: state.maxOffset,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "true";
    event.preventDefault();
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    window.scrollTo(
      0,
      scrollTopFromThumbDrag({
        startScrollTop: drag.startScrollTop,
        deltaY: event.clientY - drag.startY,
        maxScroll: drag.maxScroll,
        maxOffset: drag.maxOffset,
      }),
    );
    applyThumb();
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    applyThumb();
  }

  return (
    <div className="page-scrollbar" hidden={!visible}>
      <section
        ref={trackRef}
        className="page-scrollbar-track"
        aria-label="页面纵向滚动条"
        tabIndex={-1}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        <div ref={thumbRef} className="page-scrollbar-thumb" />
      </section>
    </div>
  );
}
