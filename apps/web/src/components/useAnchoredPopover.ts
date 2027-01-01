import { type RefObject, useLayoutEffect } from "react";
import {
  ANCHORED_POPOVER_REFRESH_EVENT,
  computeAnchoredPopoverHorizontal,
} from "../lib/popover-position.js";

type AnchoredTarget = { readonly current: HTMLElement | null };

/**
 * 推开式抽屉打开时，气泡右缘停在抽屉左侧，保持“主内容与抽屉并列”的空间关系。
 * 抽屉的平移进场动画不影响其布局宽度，因此按视口右缘与抽屉宽度计算边界。
 */
function findRightBoundary(viewportWidth: number): number {
  const drawer = document.querySelector<HTMLElement>(
    "dialog.drawer.drawer-push[open], dialog.card-detail-push[open]",
  );
  if (!drawer) return viewportWidth;
  const rect = drawer.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return viewportWidth;
  return Math.min(viewportWidth, viewportWidth - rect.width);
}

/**
 * 非模态气泡面板的定位：以触发按钮为锚点，渲染时写入绝对定位、最大高度与箭头位置。
 * 几何约定见 docs/design/anchored-popover-panels.md。
 */
export function useAnchoredPopover({
  panelRef,
  anchorRef,
  fallbackAnchorRef,
  maxWidth,
  gap = 12,
  margin = 12,
  narrowInset = 8,
  flipThreshold = 300,
  preferAbove = false,
  sidePlacement,
}: {
  panelRef: RefObject<HTMLElement | null>;
  anchorRef?: AnchoredTarget;
  fallbackAnchorRef?: AnchoredTarget;
  maxWidth: number;
  gap?: number;
  margin?: number;
  narrowInset?: number;
  flipThreshold?: number;
  preferAbove?: boolean;
  sidePlacement?: "right" | "left";
}) {
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const offsetParent = panel.offsetParent;
    // 只有真正的定位祖先才按容器内绝对坐标计算；body/静态祖先会让绝对定位参照
    // 初始包含块而不是页面容器，改为视口 fixed 坐标避免气泡跑到视口外。
    const container =
      offsetParent instanceof HTMLElement &&
      offsetParent !== document.body &&
      offsetParent !== document.documentElement &&
      getComputedStyle(offsetParent).position !== "static"
        ? offsetParent
        : null;
    let frame = 0;
    let refreshFrame = 0;

    const updatePosition = () => {
      frame = 0;
      const anchor = anchorRef?.current ?? fallbackAnchorRef?.current ?? null;
      const anchorRect = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = window.innerHeight;
      const isNarrow = window.matchMedia("(max-width: 640px)").matches;
      const containerRect = container ? container.getBoundingClientRect() : null;
      const containerLeft =
        container && containerRect ? containerRect.left + container.clientLeft : null;
      const containerTop = container && containerRect ? containerRect.top + container.clientTop : 0;
      const containerBottom =
        container && containerRect
          ? containerRect.top + container.clientTop + container.clientHeight
          : viewportHeight;
      const rightBoundary = isNarrow ? viewportWidth : findRightBoundary(viewportWidth);
      const topbarHeight =
        Number.parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue("--topbar-h"),
        ) || 56;
      const insideOpenDialog =
        container instanceof HTMLDialogElement &&
        container.open &&
        containerRect !== null &&
        containerRect.height > 0;
      const dialogBody = insideOpenDialog ? panel.closest(".modal-body") : null;
      const dialogBodyRect = dialogBody?.getBoundingClientRect() ?? null;
      const minTop = insideOpenDialog
        ? Math.max(margin, (dialogBodyRect?.top ?? containerRect.top) + 8)
        : topbarHeight + margin;
      const maxBottom = insideOpenDialog
        ? Math.min(viewportHeight - margin, (dialogBodyRect?.bottom ?? containerRect.bottom) - 8)
        : viewportHeight - margin;
      const horizontalLeftBoundary = insideOpenDialog
        ? Math.max(margin, (dialogBodyRect?.left ?? containerRect.left) + 8)
        : undefined;
      const horizontalRightBoundary = insideOpenDialog
        ? Math.min(rightBoundary, (dialogBodyRect?.right ?? containerRect.right) - 8 + margin)
        : rightBoundary;

      if (sidePlacement && anchorRect) {
        const availableHeight = Math.max(0, Math.floor(maxBottom - minTop));
        const sideWidth = Math.min(
          maxWidth,
          Math.max(0, rightBoundary - margin * 2),
          Math.max(0, viewportWidth - margin * 2),
        );
        const fitsRight = anchorRect.right + gap + sideWidth <= rightBoundary - margin;
        const fitsLeft = anchorRect.left - gap - sideWidth >= margin;
        const side =
          sidePlacement === "right"
            ? fitsRight
              ? "right"
              : fitsLeft
                ? "left"
                : null
            : fitsLeft
              ? "left"
              : fitsRight
                ? "right"
                : null;
        panel.style.width = `${sideWidth}px`;
        panel.style.maxHeight = `${availableHeight}px`;
        panel.style.top = "auto";
        panel.style.bottom = "auto";
        panel.style.right = "auto";
        panel.style.left = "auto";

        if (side) {
          const panelHeight = Math.min(panel.scrollHeight, availableHeight);
          const centeredTop = anchorRect.top + anchorRect.height / 2 - panelHeight / 2;
          const top = Math.min(
            Math.max(centeredTop, minTop),
            Math.max(minTop, viewportHeight - margin - panelHeight),
          );
          const left =
            side === "right" ? anchorRect.right + gap : anchorRect.left - gap - sideWidth;
          panel.dataset.placement = side;
          panel.dataset.anchored = "true";
          if (!containerRect) {
            panel.style.position = "fixed";
            panel.style.left = `${left}px`;
            panel.style.top = `${top}px`;
          } else {
            panel.style.position = "absolute";
            panel.style.left = `${left - (containerLeft ?? 0)}px`;
            panel.style.top = `${top - containerTop}px`;
          }
          const arrowEdge = Math.min(18, panelHeight / 2);
          const arrowY = Math.min(
            Math.max(anchorRect.top + anchorRect.height / 2 - top, arrowEdge),
            Math.max(arrowEdge, panelHeight - arrowEdge),
          );
          panel.style.setProperty("--popover-arrow-y", `${arrowY}px`);
          return;
        }

        // Narrow viewports fall back to below/above with horizontal clamping.
        const width = sideWidth;
        const { left } = computeAnchoredPopoverHorizontal({
          anchorLeft: anchorRect.left,
          containerLeft,
          containerWidth: container?.clientWidth ?? 0,
          isNarrow,
          maxWidth: width,
          margin,
          narrowInset,
          viewportWidth,
          rightBoundary: horizontalRightBoundary,
          leftBoundary: horizontalLeftBoundary,
        });
        const spaceBelow = maxBottom - (anchorRect.bottom + gap) - margin;
        const spaceAbove = anchorRect.top - gap - minTop;
        const naturalHeight = panel.scrollHeight;
        const fitsBelow = spaceBelow >= naturalHeight;
        const fitsAbove = spaceAbove >= naturalHeight;
        const placeAbove = !fitsBelow && (fitsAbove || spaceAbove > spaceBelow);
        const available = Math.max(0, Math.floor(placeAbove ? spaceAbove : spaceBelow));
        panel.dataset.placement = placeAbove ? "above" : "below";
        panel.dataset.anchored = "true";
        panel.style.maxHeight = `${available}px`;
        if (!containerRect) {
          panel.style.position = "fixed";
          panel.style.left = `${left}px`;
          if (placeAbove) {
            panel.style.bottom = `${viewportHeight - anchorRect.top + gap}px`;
          } else {
            panel.style.top = `${anchorRect.bottom + gap}px`;
          }
        } else {
          panel.style.position = "absolute";
          panel.style.left = `${left - (containerLeft ?? 0)}px`;
          if (placeAbove) {
            panel.style.bottom = `${containerBottom - anchorRect.top + gap}px`;
          } else {
            panel.style.top = `${anchorRect.bottom - containerTop + gap}px`;
          }
        }
        const arrowEdge = Math.min(18, width / 2);
        const arrowCenter = anchorRect.left + anchorRect.width / 2 - left;
        const arrowX = Math.min(
          Math.max(arrowCenter, arrowEdge),
          Math.max(arrowEdge, width - arrowEdge),
        );
        panel.style.setProperty("--popover-arrow-x", `${arrowX}px`);
        return;
      }

      const { left, width } = computeAnchoredPopoverHorizontal({
        anchorLeft: anchorRect ? anchorRect.left : null,
        containerLeft,
        containerWidth: container?.clientWidth ?? 0,
        isNarrow,
        maxWidth,
        margin,
        narrowInset,
        viewportWidth,
        rightBoundary: horizontalRightBoundary,
        leftBoundary: horizontalLeftBoundary,
      });

      const spaceBelow = anchorRect
        ? maxBottom - (anchorRect.bottom + gap) - margin
        : maxBottom - margin - minTop;
      const spaceAbove = anchorRect ? anchorRect.top - gap - minTop : 0;
      const naturalHeight = panel.scrollHeight;
      const fitsAbove = spaceAbove >= naturalHeight;
      const fitsBelow = spaceBelow >= naturalHeight;
      const placeAbove = anchorRect
        ? preferAbove
          ? fitsAbove || (!fitsBelow && spaceAbove > spaceBelow)
          : spaceBelow < flipThreshold && spaceAbove > spaceBelow
        : false;
      const available = Math.max(0, Math.floor(placeAbove ? spaceAbove : spaceBelow));

      panel.dataset.placement = placeAbove ? "above" : "below";
      panel.dataset.anchored = anchorRect ? "true" : "false";
      panel.style.width = `${width}px`;
      panel.style.maxHeight = `${available}px`;
      panel.style.top = "auto";
      panel.style.bottom = "auto";
      panel.style.right = "auto";

      if (!containerRect) {
        panel.style.position = "fixed";
        panel.style.left = `${left}px`;
        if (!anchorRect) panel.style.top = `${minTop}px`;
        else if (placeAbove) {
          panel.style.bottom = `${viewportHeight - anchorRect.top + gap}px`;
        } else panel.style.top = `${anchorRect.bottom + gap}px`;
      } else {
        const leftInContainer = left - (containerLeft ?? 0);
        panel.style.position = "absolute";
        panel.style.left = `${leftInContainer}px`;
        if (!anchorRect) panel.style.top = `${containerRect.height + gap}px`;
        else if (placeAbove) {
          panel.style.bottom = `${containerBottom - anchorRect.top + gap}px`;
        } else panel.style.top = `${anchorRect.bottom - containerTop + gap}px`;
      }

      const edge = Math.min(18, width / 2);
      const arrowCenter = anchorRect ? anchorRect.left + anchorRect.width / 2 - left : width / 2;
      const arrowX = Math.min(Math.max(arrowCenter, edge), Math.max(edge, width - edge));
      panel.style.setProperty("--popover-arrow-x", `${arrowX}px`);
    };

    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updatePosition);
    };

    updatePosition();
    const refreshAfterLayout = () => {
      if (refreshFrame) window.cancelAnimationFrame(refreshFrame);
      refreshFrame = window.requestAnimationFrame(() => {
        // 等粘顶表头的 translateY 完成一次布局/绘制后再读取锚点矩形，避免用旧偏移定位。
        refreshFrame = window.requestAnimationFrame(() => {
          refreshFrame = 0;
          updatePosition();
        });
      });
    };
    window.addEventListener("resize", schedule);
    // 表格容器横滚或页面滚动时锚点会相对定位容器移动，捕获阶段监听所有滚动重算位置。
    window.addEventListener("scroll", schedule, true);
    // 页面级粘顶表头或工具栏高度变化时，锚点会受吸顶偏移移动，布局应用后再刷新气泡位置。
    window.addEventListener(ANCHORED_POPOVER_REFRESH_EVENT, refreshAfterLayout);
    const observer = new ResizeObserver(schedule);
    const anchor = anchorRef?.current ?? fallbackAnchorRef?.current;
    if (anchor) observer.observe(anchor);
    if (container) observer.observe(container);
    // 页面上方出现提示条、筛选 chips 撑高工具栏或账号作用域条时，锚点会随布局位移：
    // 观察文档与正文尺寸变化，保证气泡重新测量并留在视口内，不依赖下一次窗口滚动。
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (refreshFrame) window.cancelAnimationFrame(refreshFrame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener(ANCHORED_POPOVER_REFRESH_EVENT, refreshAfterLayout);
      observer.disconnect();
    };
  }, [
    panelRef.current,
    anchorRef,
    fallbackAnchorRef,
    maxWidth,
    gap,
    margin,
    narrowInset,
    flipThreshold,
    preferAbove,
    sidePlacement,
  ]);
}
