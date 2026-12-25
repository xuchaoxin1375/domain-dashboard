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
 * 计算页面级宽表吸顶表头所需的纵向平移量。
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
  return Math.round(Math.min(raw, max));
}

/**
 * 页面级宽表吸顶表头与粘顶工具栏的滚动联动：
 * 固定顶栏下的工具栏由 CSS `position: sticky` 粘顶，
 * 表头按工具栏实际高度计算纵向偏移并写入 `--domains-thead-offset`，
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
      scroll.style.removeProperty("--domains-thead-offset");
      return;
    }

    let lastOffset: number | null = null;
    const apply = () => {
      if (!scroll.isConnected || !dock.isConnected) return;
      const scrollRect = scroll.getBoundingClientRect();
      const headerHeight = scroll.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      if (scrollRect.width <= 0 || headerHeight <= 0) return;
      const topbarHeight =
        Number.parseFloat(
          window.getComputedStyle(document.documentElement).getPropertyValue("--topbar-h"),
        ) || 56;
      const offset = computeStickyTableHeadOffset({
        stickyTop: topbarHeight + dock.offsetHeight,
        scrollTop: scrollRect.top,
        scrollBottom: scrollRect.bottom,
        headerHeight,
      });
      if (offset !== lastOffset) {
        lastOffset = offset;
        scroll.style.setProperty("--domains-thead-offset", `${offset}px`);
        window.dispatchEvent(new Event(ANCHORED_POPOVER_REFRESH_EVENT));
      }
    };

    apply();
    window.addEventListener("scroll", apply, { passive: true });
    window.addEventListener("resize", apply);
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    resizeObserver?.observe(scroll);
    resizeObserver?.observe(dock);
    const table = scroll.querySelector("table");
    if (table) resizeObserver?.observe(table);
    const page = scroll.closest(".page");
    if (page) resizeObserver?.observe(page);
    return () => {
      window.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      resizeObserver?.disconnect();
      scroll.style.removeProperty("--domains-thead-offset");
      window.dispatchEvent(new Event(ANCHORED_POPOVER_REFRESH_EVENT));
    };
  }, [enabled, scrollElement]);

  return { stickyDockRef, tableScrollRef, setTableScrollElement };
}

export type StickyTableHeadRefs = {
  stickyDockRef: RefObject<HTMLDivElement | null>;
  tableScrollRef: RefObject<HTMLElement | null>;
  setTableScrollElement: (node: HTMLElement | null) => void;
};
