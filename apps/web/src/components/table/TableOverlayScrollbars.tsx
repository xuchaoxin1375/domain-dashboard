import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  computePageScrollbarThumb,
  scrollTopForThumbCenter,
  scrollTopFromThumbDrag,
} from "../../lib/page-scrollbar.js";
import {
  computeTableScrollbarThumb,
  scrollByArrowStep,
  scrollLeftForThumbCenter,
  scrollLeftFromThumbDrag,
  TABLE_SCROLLBAR_ARROW_STEP_X,
  TABLE_SCROLLBAR_ARROW_STEP_Y,
} from "../../lib/table-scrollbar.js";
import {
  computeTableScrollMaxHeight,
  resolveBelowCardHeight,
  TABLE_SCROLL_LANE,
} from "../../lib/table-viewport.js";

export interface TableOverlayScrollbarsProps {
  /** 表格独立滚动区（`.table-scroll`）的 ref。 */
  targetRef: RefObject<HTMLElement | null>;
  /** 底部横向滑块的区域可访问名称。 */
  horizontalLabel: string;
  /** 右沿纵向滑块的区域可访问名称。 */
  verticalLabel: string;
}

interface Metrics {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  trackWidth: number;
  trackHeight: number;
}

interface DragState {
  axis: "x" | "y";
  pointerId: number;
  start: number;
  startScroll: number;
  maxScroll: number;
  maxOffset: number;
}

const EMPTY_METRICS: Metrics = {
  scrollWidth: 0,
  clientWidth: 0,
  scrollHeight: 0,
  clientHeight: 0,
  trackWidth: 0,
  trackHeight: 0,
};

/**
 * 表格独立滚动视口：表格在自己的滚动区里纵横滚动，纵向滑块与横向滑块各占独立区域
 * （纵向在滚动区右侧一列，横向优先挂到吸底表尾顶部，无表尾时占滚动区下方一行），不覆盖表格内容。
 * 滚动条槽（白底细边 + 6px 圆角滑块 + 两端步进箭头）避让冻结常驻区域：纵向从吸顶表头下缘开始，
 * 横向位于粘左选择列与粘右操作列之间，不越界进入表头或固定列；表尾吸底/批量条停靠时横向槽随表尾可见、
 * 纵向槽底边收口到 sticky 底部工具条上方；同时按视口高度写入 `--table-scroll-max-height`，
 * 让卡片整体落在视口内。
 */
export function TableOverlayScrollbars({
  targetRef,
  horizontalLabel,
  verticalLabel,
}: TableOverlayScrollbarsProps) {
  const hTrackRef = useRef<HTMLElement>(null);
  const hThumbRef = useRef<HTMLDivElement>(null);
  const vTrackRef = useRef<HTMLElement>(null);
  const vThumbRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<Metrics>(EMPTY_METRICS);
  const dragRef = useRef<DragState | null>(null);
  const frameRef = useRef(0);
  const [overflow, setOverflow] = useState({ x: false, y: false });
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null);

  // 横向槽挂到吸底表尾顶部（TableFooter 的滚动条槽位）：表尾吸底或批量条停靠时横向槽仍常驻可见；
  // 没有表尾的表回退为渲染在 .table-scroll-frame 第二行。
  useLayoutEffect(() => {
    const card = targetRef.current?.closest<HTMLElement>(".table-card");
    if (!card) {
      setFooterSlot(null);
      return;
    }
    const resolve = () => {
      const slot = card.querySelector<HTMLElement>(".table-footer-scrollbar");
      setFooterSlot((prev) => (prev === slot ? prev : slot));
    };
    resolve();
    const observer = new MutationObserver(resolve);
    observer.observe(card, { childList: true });
    return () => observer.disconnect();
  }, [targetRef]);

  const applyThumbs = useCallback(() => {
    const target = targetRef.current;
    if (!target) return;
    const metrics = metricsRef.current;

    // 滚动条常驻：不溢出时滑块占满整条轨道（不可拖动），溢出时按比例计算。
    const horizontal = computeTableScrollbarThumb({
      scrollWidth: metrics.scrollWidth,
      clientWidth: metrics.clientWidth,
      trackWidth: metrics.trackWidth,
      scrollLeft: target.scrollLeft,
    });
    if (hThumbRef.current) {
      hThumbRef.current.style.width = `${horizontal.visible ? horizontal.thumbWidth : metrics.trackWidth}px`;
      hThumbRef.current.style.transform = `translate3d(${horizontal.visible ? horizontal.offset : 0}px, 0, 0)`;
    }

    const vertical = computePageScrollbarThumb({
      scrollHeight: metrics.scrollHeight,
      clientHeight: metrics.clientHeight,
      trackHeight: metrics.trackHeight,
      scrollTop: target.scrollTop,
    });
    if (vThumbRef.current) {
      vThumbRef.current.style.height = `${vertical.visible ? vertical.thumbHeight : metrics.trackHeight}px`;
      vThumbRef.current.style.transform = `translate3d(0, ${vertical.visible ? vertical.offset : 0}px, 0)`;
    }
  }, [targetRef]);

  // 纵向槽的可见底边收口到吸底表尾/批量条的顶边：sticky 底部工具条停靠时纵向槽与底部箭头不被遮挡。
  const syncStickyChrome = useCallback(() => {
    const target = targetRef.current;
    if (!target) return;
    const frame = target.closest<HTMLElement>(".table-scroll-frame");
    const yContainer = vTrackRef.current?.closest<HTMLElement>(".table-overlay-scrollbar-y");
    if (!frame || !yContainer) return;
    const card = target.closest<HTMLElement>(".table-card");
    const yRect = yContainer.getBoundingClientRect();
    let chromeTop = Number.POSITIVE_INFINITY;
    const footer = card?.querySelector<HTMLElement>(".table-footer");
    if (footer) {
      const rect = footer.getBoundingClientRect();
      if (rect.height > 0) chromeTop = Math.min(chromeTop, rect.top);
    }
    const bulk = card?.querySelector<HTMLElement>(".bulk-bar");
    if (bulk) {
      const rect = bulk.getBoundingClientRect();
      if (rect.height > 0 && rect.right > yRect.left && rect.left < yRect.right) {
        chromeTop = Math.min(chromeTop, rect.top);
      }
    }
    const overlap = Number.isFinite(chromeTop) ? Math.max(0, yRect.bottom - chromeTop) : 0;
    frame.style.setProperty("--table-scrollbar-y-bottom", `${Math.round(overlap * 10) / 10}px`);
    const track = vTrackRef.current;
    if (track) {
      const nextTrackHeight = track.clientHeight;
      if (metricsRef.current.trackHeight !== nextTrackHeight) {
        metricsRef.current = { ...metricsRef.current, trackHeight: nextTrackHeight };
      }
    }
    applyThumbs();
  }, [applyThumbs, targetRef]);

  const measure = useCallback(() => {
    const target = targetRef.current;
    if (!target) return;
    const card = target.closest<HTMLElement>(".table-card");

    // 滚动条槽避让冻结常驻区域：纵向让开吸顶表头高度，横向让开粘左/粘右固定列宽度。
    // 固定列在窄屏可能被媒体查询取消粘性（position: static），此时不作为冻结区让位。
    // 变量挂在卡片上，让 frame 内的纵向槽与表尾槽位内的横向槽共用同一组 inset。
    if (card) {
      const header = target.querySelector<HTMLElement>("thead");
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      const stickyColumnWidth = (selector: string) => {
        const cell = target.querySelector<HTMLElement>(selector);
        if (!cell || window.getComputedStyle(cell).position !== "sticky") return 0;
        return cell.getBoundingClientRect().width;
      };
      card.style.setProperty("--table-scrollbar-inset-top", `${Math.round(headerHeight)}px`);
      card.style.setProperty(
        "--table-scrollbar-inset-left",
        `${Math.round(stickyColumnWidth("thead .col-check"))}px`,
      );
      card.style.setProperty(
        "--table-scrollbar-inset-right",
        `${Math.round(stickyColumnWidth("thead .col-actions"))}px`,
      );
    }

    const scrollWidth = target.scrollWidth;
    const clientWidth = target.clientWidth;
    const scrollHeight = target.scrollHeight;
    const clientHeight = target.clientHeight;
    const trackWidth =
      hTrackRef.current && hTrackRef.current.clientWidth > 0
        ? hTrackRef.current.clientWidth
        : Math.max(0, clientWidth);
    const trackHeight =
      vTrackRef.current && vTrackRef.current.clientHeight > 0
        ? vTrackRef.current.clientHeight
        : Math.max(0, clientHeight);
    metricsRef.current = {
      scrollWidth,
      clientWidth,
      scrollHeight,
      clientHeight,
      trackWidth,
      trackHeight,
    };
    const hOverflow = scrollWidth - clientWidth > 1;
    const vOverflow = scrollHeight - clientHeight > 1;
    setOverflow({ x: hOverflow, y: vOverflow });

    if (card && !card.closest("dialog")) {
      const footer = card.querySelector<HTMLElement>(".table-footer");
      const bulk = card.querySelector<HTMLElement>(".bulk-bar");
      // 卡片上下边框也占高度，一并扣除，避免文档多出几像素页面滚动。
      const borderHeight = card.offsetHeight - card.clientHeight;
      // 横向槽有表尾时挂在表尾滚动条槽位内（高度已含在 footer.offsetHeight），无表尾时占 frame 第二行。
      const horizontalInFooter = Boolean(
        footer?.querySelector(".table-footer-scrollbar .table-overlay-scrollbar-x"),
      );
      const footerHeight =
        (footer?.offsetHeight ?? 0) +
        (bulk ? bulk.offsetHeight + 8 : 0) +
        borderHeight +
        (horizontalInFooter ? 0 : TABLE_SCROLL_LANE);
      // 卡片下方到 .main-inner 底部之间的内容（页脚说明行等）与吸顶工具栏都占视口高度：
      // 页面滚动到底时表格视口需停在吸顶工具栏下方，不遮住表头与纵向滚动条顶部。
      const mainInner = card.closest<HTMLElement>(".main-inner");
      const bottomGap = mainInner
        ? Number.parseFloat(window.getComputedStyle(mainInner).paddingBottom) || undefined
        : undefined;
      let belowCardHeight = 0;
      let stickyDockHeight = 0;
      if (mainInner) {
        const cardRect = card.getBoundingClientRect();
        const mainRect = mainInner.getBoundingClientRect();
        belowCardHeight = resolveBelowCardHeight(
          mainRect.bottom - cardRect.bottom - (bottomGap ?? 0),
        );
        const dock = card
          .closest<HTMLElement>(".page")
          ?.querySelector<HTMLElement>(".table-toolbar-dock");
        if (dock) {
          const dockStyle = window.getComputedStyle(dock);
          if (dockStyle.position === "sticky") {
            stickyDockHeight =
              dock.getBoundingClientRect().height +
              (Number.parseFloat(dockStyle.marginBottom) || 0);
          }
        }
      }
      const topbarHeight =
        Number.parseFloat(
          window.getComputedStyle(document.documentElement).getPropertyValue("--topbar-h"),
        ) || 56;
      const maxHeight = computeTableScrollMaxHeight({
        viewportHeight: window.innerHeight,
        topbarHeight,
        footerHeight,
        belowCardHeight,
        stickyDockHeight,
        ...(bottomGap === undefined ? {} : { bottomGap }),
      });
      card.style.setProperty("--table-scroll-max-height", `${maxHeight}px`);
    }

    syncStickyChrome();
  }, [syncStickyChrome, targetRef]);

  const scheduleSync = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      applyThumbs();
    });
  }, [applyThumbs]);

  useLayoutEffect(() => {
    let disposed = false;
    let retryFrame = 0;
    let cleanup: (() => void) | null = null;

    const setup = () => {
      if (disposed) return;
      const target = targetRef.current;
      if (!target) {
        retryFrame = requestAnimationFrame(setup);
        return;
      }
      let measureFrame = 0;
      const scheduleMeasure = () => {
        cancelAnimationFrame(measureFrame);
        measureFrame = requestAnimationFrame(measure);
      };

      measure();
      const observer = new ResizeObserver(scheduleMeasure);
      observer.observe(target);
      const table = target.querySelector("table");
      if (table) observer.observe(table);
      const card = target.closest(".table-card");
      const footer = card?.querySelector(".table-footer");
      if (footer) observer.observe(footer);
      const dock = target.closest(".page")?.querySelector<HTMLElement>(".table-toolbar-dock");
      if (dock) observer.observe(dock);
      observer.observe(document.documentElement);
      if (document.body) observer.observe(document.body);
      target.addEventListener("scroll", scheduleSync, { passive: true });
      window.addEventListener("scroll", syncStickyChrome, { passive: true });
      window.addEventListener("resize", scheduleMeasure);
      let footerMutation: MutationObserver | null = null;
      if (footer) {
        footerMutation = new MutationObserver(syncStickyChrome);
        footerMutation.observe(footer, { attributes: true, attributeFilter: ["class", "style"] });
      }
      let cardMutation: MutationObserver | null = null;
      if (card) {
        cardMutation = new MutationObserver(scheduleMeasure);
        cardMutation.observe(card, { childList: true });
      }
      cleanup = () => {
        cancelAnimationFrame(measureFrame);
        cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
        observer.disconnect();
        footerMutation?.disconnect();
        cardMutation?.disconnect();
        target.removeEventListener("scroll", scheduleSync);
        window.removeEventListener("scroll", syncStickyChrome);
        window.removeEventListener("resize", scheduleMeasure);
      };
    };

    setup();
    return () => {
      disposed = true;
      cancelAnimationFrame(retryFrame);
      cleanup?.();
    };
  }, [measure, scheduleSync, syncStickyChrome, targetRef]);

  // 横向槽在 frame 与表尾槽位之间切换（portal 落位）后，按新节点尺寸同步刷新滑块几何，
  // 避免新挂载的轨道在下一帧观测前出现滑块宽度为 0 的空窗。
  // biome-ignore lint/correctness/useExhaustiveDependencies: footerSlot 是触发信号，portal 落位后立即重测
  useLayoutEffect(() => {
    measure();
  }, [footerSlot, measure]);

  function handleHorizontalPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const target = targetRef.current;
    const track = hTrackRef.current;
    if (!target || !track) return;
    const metrics = metricsRef.current;
    const state = computeTableScrollbarThumb({
      scrollWidth: metrics.scrollWidth,
      clientWidth: metrics.clientWidth,
      trackWidth: metrics.trackWidth,
      scrollLeft: target.scrollLeft,
    });
    if (!state.visible || state.maxOffset <= 0) return;
    const rect = track.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    const onThumb = pointerX >= state.offset && pointerX <= state.offset + state.thumbWidth;
    let startScroll = target.scrollLeft;
    if (!onThumb) {
      startScroll = scrollLeftForThumbCenter({
        pointerX,
        thumbWidth: state.thumbWidth,
        maxScroll: state.maxScroll,
        maxOffset: state.maxOffset,
      });
      target.scrollLeft = startScroll;
      applyThumbs();
    }
    dragRef.current = {
      axis: "x",
      pointerId: event.pointerId,
      start: event.clientX,
      startScroll,
      maxScroll: state.maxScroll,
      maxOffset: state.maxOffset,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "true";
    event.preventDefault();
  }

  function handleVerticalPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const target = targetRef.current;
    const track = vTrackRef.current;
    if (!target || !track) return;
    const metrics = metricsRef.current;
    const state = computePageScrollbarThumb({
      scrollHeight: metrics.scrollHeight,
      clientHeight: metrics.clientHeight,
      trackHeight: metrics.trackHeight,
      scrollTop: target.scrollTop,
    });
    if (!state.visible || state.maxOffset <= 0) return;
    const rect = track.getBoundingClientRect();
    const pointerY = event.clientY - rect.top;
    const onThumb = pointerY >= state.offset && pointerY <= state.offset + state.thumbHeight;
    let startScroll = target.scrollTop;
    if (!onThumb) {
      startScroll = scrollTopForThumbCenter({
        pointerY,
        thumbHeight: state.thumbHeight,
        maxScroll: state.maxScroll,
        maxOffset: state.maxOffset,
      });
      target.scrollTop = startScroll;
      applyThumbs();
    }
    dragRef.current = {
      axis: "y",
      pointerId: event.pointerId,
      start: event.clientY,
      startScroll,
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
    const target = targetRef.current;
    if (!target) return;
    if (drag.axis === "x") {
      target.scrollLeft = scrollLeftFromThumbDrag({
        startScrollLeft: drag.startScroll,
        deltaX: event.clientX - drag.start,
        maxScroll: drag.maxScroll,
        maxOffset: drag.maxOffset,
      });
    } else {
      target.scrollTop = scrollTopFromThumbDrag({
        startScrollTop: drag.startScroll,
        deltaY: event.clientY - drag.start,
        maxScroll: drag.maxScroll,
        maxOffset: drag.maxOffset,
      });
    }
    applyThumbs();
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    applyThumbs();
  }

  function nudge(axis: "x" | "y", step: number) {
    const target = targetRef.current;
    if (!target) return;
    if (axis === "x") {
      target.scrollLeft = scrollByArrowStep({
        current: target.scrollLeft,
        step,
        maxScroll: target.scrollWidth - target.clientWidth,
      });
    } else {
      target.scrollTop = scrollByArrowStep({
        current: target.scrollTop,
        step,
        maxScroll: target.scrollHeight - target.clientHeight,
      });
    }
    applyThumbs();
  }

  const horizontalScrollbar = (
    <div className="table-overlay-scrollbar table-overlay-scrollbar-x">
      <div className="table-overlay-lane">
        <button
          type="button"
          className="table-overlay-arrow"
          aria-label={`${horizontalLabel}：向左`}
          tabIndex={-1}
          disabled={!overflow.x}
          onClick={() => nudge("x", -TABLE_SCROLLBAR_ARROW_STEP_X)}
        >
          <span
            className="table-overlay-arrow-icon table-overlay-arrow-icon-left"
            aria-hidden="true"
          />
        </button>
        <section
          ref={hTrackRef}
          className="table-overlay-track"
          data-idle={overflow.x ? undefined : "true"}
          aria-label={horizontalLabel}
          tabIndex={-1}
          onPointerDown={handleHorizontalPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          <div ref={hThumbRef} className="table-overlay-thumb" />
        </section>
        <button
          type="button"
          className="table-overlay-arrow"
          aria-label={`${horizontalLabel}：向右`}
          tabIndex={-1}
          disabled={!overflow.x}
          onClick={() => nudge("x", TABLE_SCROLLBAR_ARROW_STEP_X)}
        >
          <span
            className="table-overlay-arrow-icon table-overlay-arrow-icon-right"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );

  const verticalScrollbar = (
    <div className="table-overlay-scrollbar table-overlay-scrollbar-y">
      <div className="table-overlay-lane">
        <button
          type="button"
          className="table-overlay-arrow"
          aria-label={`${verticalLabel}：向上`}
          tabIndex={-1}
          disabled={!overflow.y}
          onClick={() => nudge("y", -TABLE_SCROLLBAR_ARROW_STEP_Y)}
        >
          <span
            className="table-overlay-arrow-icon table-overlay-arrow-icon-up"
            aria-hidden="true"
          />
        </button>
        <section
          ref={vTrackRef}
          className="table-overlay-track"
          data-idle={overflow.y ? undefined : "true"}
          aria-label={verticalLabel}
          tabIndex={-1}
          onPointerDown={handleVerticalPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          <div ref={vThumbRef} className="table-overlay-thumb" />
        </section>
        <button
          type="button"
          className="table-overlay-arrow"
          aria-label={`${verticalLabel}：向下`}
          tabIndex={-1}
          disabled={!overflow.y}
          onClick={() => nudge("y", TABLE_SCROLLBAR_ARROW_STEP_Y)}
        >
          <span
            className="table-overlay-arrow-icon table-overlay-arrow-icon-down"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {footerSlot ? createPortal(horizontalScrollbar, footerSlot) : horizontalScrollbar}
      {verticalScrollbar}
    </>
  );
}
