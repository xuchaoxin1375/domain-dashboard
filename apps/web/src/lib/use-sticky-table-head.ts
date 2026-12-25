import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { ANCHORED_POPOVER_REFRESH_EVENT } from "./popover-position.js";

export interface StickyTableHeadOffsetInput {
  /** 粘顶线距视口顶部的距离（固定顶栏 + 粘顶工具区高度）。 */
  stickyTop: number;
  /** 表格滚动容器（含表头）在视口中的自然顶部位置。 */
  scrollTop: number;
  /** 表格滚动容器底部在视口中的位置。 */
  scrollBottom: number;
  /** 表头行高。 */
  headerHeight: number;
}

/**
 * 计算页面级宽表吸顶表头所需的纵向平移量（未启用单轴滚动容器时的回退路径）。
 * 表头通过 `translateY` 保持在粘顶线下方，并在表格末尾归还到流内，
 * 因此不需要把横向滚动容器变成纵向滚动容器，也不会破坏表头与横滚列的对齐。
 */
export function computeStickyTableHeadOffset({
  stickyTop,
  scrollTop,
  scrollBottom,
  headerHeight,
}: StickyTableHeadOffsetInput): number {
  const raw = stickyTop - scrollTop;
  if (raw <= 0) return 0;
  const max = Math.max(0, scrollBottom - headerHeight - scrollTop);
  return Math.min(raw, max);
}

type CssSupportsProbe = {
  supports?: (conditionText: string) => boolean;
};

const STICKY_HEAD_ATTRIBUTE = "data-sticky-head";
const STICKY_HEAD_TOP_PROPERTY = "--table-sticky-head-top";
const STICKY_HEAD_OFFSET_PROPERTY = "--table-sticky-head-offset";

/**
 * 检测 Chromium 单轴滚动容器（`overflow: auto clip` 让横向滚动容器不再成为纵向 sticky 参照）。
 * 先查 named-feature，再用 `overflow: auto clip` 的计算值确认：特性未生效的引擎会把
 * `overflow-y: clip` 计算为 `hidden`，避免把此类引擎误判为原生吸顶可用。
 */
export function supportsSingleAxisScrollContainers(css?: CssSupportsProbe): boolean {
  const probe =
    css ?? (typeof CSS === "undefined" ? undefined : (CSS as unknown as CssSupportsProbe));
  if (!probe || typeof probe.supports !== "function") return false;
  try {
    if (!probe.supports("named-feature(single-axis-scroll-container)")) return false;
  } catch {
    return false;
  }
  if (css) return true;
  if (typeof document === "undefined" || !document.body) return false;
  const element = document.createElement("div");
  element.setAttribute("aria-hidden", "true");
  element.style.cssText =
    "position:absolute;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "overflow-x:auto;overflow-y:clip;";
  document.body.appendChild(element);
  try {
    const style = window.getComputedStyle(element);
    return style.overflowX === "auto" && style.overflowY === "clip";
  } finally {
    element.remove();
  }
}

function readTopbarHeight(): number {
  return (
    Number.parseFloat(
      window.getComputedStyle(document.documentElement).getPropertyValue("--topbar-h"),
    ) || 56
  );
}

function clearStickyHeadState(scroll: HTMLElement): void {
  scroll.style.removeProperty(STICKY_HEAD_OFFSET_PROPERTY);
  scroll.style.removeProperty(STICKY_HEAD_TOP_PROPERTY);
  scroll.removeAttribute(STICKY_HEAD_ATTRIBUTE);
}

/**
 * 页面级宽表吸顶表头与粘顶工具栏的滚动联动（域名列表、账号列表共用）：
 * 支持单轴滚动容器的浏览器（Chromium 156+，含 Electron 45）由原生 `position: sticky` 负责纵向吸顶，
 * 只用 ResizeObserver 在顶栏/工具栏高度变化时更新 `--table-sticky-head-top`；
 * 未支持的浏览器回退到页面滚动监听计算 `--table-sticky-head-offset`，并通过缓存几何避免滚动回调内读取布局。
 * 水平滚动仍由原生 `.table-scroll` 处理，表头与表体列保持天然对齐。
 */
export function useStickyTableHead(enabled: boolean) {
  const stickyDockRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const setTableScrollElement = useCallback((node: HTMLElement | null) => {
    tableScrollRef.current = node;
    setScrollElement(node);
  }, []);

  useLayoutEffect(() => {
    const scroll = scrollElement;
    if (!scroll) return;
    const dock = stickyDockRef.current;
    if (!enabled || !dock) {
      clearStickyHeadState(scroll);
      return;
    }

    const native = supportsSingleAxisScrollContainers();
    const dispatchRefresh = () => {
      window.dispatchEvent(new Event(ANCHORED_POPOVER_REFRESH_EVENT));
    };

    if (native) {
      clearStickyHeadState(scroll);
      scroll.setAttribute(STICKY_HEAD_ATTRIBUTE, "native");
      let lastStickyTop: number | null = null;

      const apply = () => {
        if (!scroll.isConnected || !dock.isConnected) return;
        const stickyTop = readTopbarHeight() + dock.offsetHeight;
        if (!Number.isFinite(stickyTop) || stickyTop === lastStickyTop) return;
        lastStickyTop = stickyTop;
        scroll.style.setProperty(STICKY_HEAD_TOP_PROPERTY, `${stickyTop}px`);
        dispatchRefresh();
      };

      apply();
      window.addEventListener("resize", apply);
      const resizeObserver =
        typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
      resizeObserver?.observe(dock);
      return () => {
        window.removeEventListener("resize", apply);
        resizeObserver?.disconnect();
        clearStickyHeadState(scroll);
        if (lastStickyTop !== null) dispatchRefresh();
      };
    }

    clearStickyHeadState(scroll);
    scroll.setAttribute(STICKY_HEAD_ATTRIBUTE, "fallback");
    let lastOffset: number | null = null;
    let geometry: {
      stickyTop: number;
      headerHeight: number;
      tableTopDoc: number;
      tableBottomDoc: number;
    } | null = null;

    const measure = () => {
      if (!scroll.isConnected || !dock.isConnected) return;
      const scrollRect = scroll.getBoundingClientRect();
      const headerHeight = scroll.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      if (scrollRect.width <= 0 || headerHeight <= 0) return;
      geometry = {
        stickyTop: readTopbarHeight() + dock.offsetHeight,
        headerHeight,
        tableTopDoc: scrollRect.top + window.scrollY,
        tableBottomDoc: scrollRect.bottom + window.scrollY,
      };
    };

    const applyFallbackOffset = () => {
      if (!geometry) return;
      const offset = computeStickyTableHeadOffset({
        stickyTop: geometry.stickyTop,
        scrollTop: geometry.tableTopDoc - window.scrollY,
        scrollBottom: geometry.tableBottomDoc - window.scrollY,
        headerHeight: geometry.headerHeight,
      });
      if (offset === lastOffset) return;
      lastOffset = offset;
      scroll.style.setProperty(STICKY_HEAD_OFFSET_PROPERTY, `${offset}px`);
      dispatchRefresh();
    };

    const remeasure = () => {
      measure();
      applyFallbackOffset();
    };

    remeasure();
    window.addEventListener("scroll", applyFallbackOffset, { passive: true });
    window.addEventListener("resize", remeasure);
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(remeasure);
    resizeObserver?.observe(scroll);
    resizeObserver?.observe(dock);
    const table = scroll.querySelector("table");
    if (table) resizeObserver?.observe(table);
    const page = scroll.closest(".page");
    if (page) resizeObserver?.observe(page);
    resizeObserver?.observe(document.documentElement);
    return () => {
      window.removeEventListener("scroll", applyFallbackOffset);
      window.removeEventListener("resize", remeasure);
      resizeObserver?.disconnect();
      clearStickyHeadState(scroll);
      dispatchRefresh();
    };
  }, [enabled, scrollElement]);

  return { stickyDockRef, tableScrollRef, setTableScrollElement };
}

export type StickyTableHeadRefs = {
  stickyDockRef: RefObject<HTMLDivElement | null>;
  tableScrollRef: RefObject<HTMLElement | null>;
  setTableScrollElement: (node: HTMLElement | null) => void;
};
