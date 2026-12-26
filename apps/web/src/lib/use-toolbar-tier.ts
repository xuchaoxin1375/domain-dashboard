import { type RefObject, useEffect, useState } from "react";

export type ToolbarTier = "compact" | "medium" | "wide";

/** 实测阈值：≥740px 单行可容纳条件筛选与显示选项，≥920px 还可容纳视图切换。 */
export const TOOLBAR_MEDIUM_MIN_WIDTH = 740;
export const TOOLBAR_WIDE_MIN_WIDTH = 920;

export function resolveToolbarTier(width: number | null | undefined): ToolbarTier {
  if (typeof width !== "number" || !Number.isFinite(width)) return "compact";
  if (width >= TOOLBAR_WIDE_MIN_WIDTH) return "wide";
  if (width >= TOOLBAR_MEDIUM_MIN_WIDTH) return "medium";
  return "compact";
}

/** 按工具栏实际像素宽度分档，容器因侧栏折叠/展开变宽时自动露出更多常用操作。 */
export function useToolbarTier(ref: RefObject<HTMLElement | null>): ToolbarTier {
  const [tier, setTier] = useState<ToolbarTier>("compact");

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setTier(resolveToolbarTier(element.clientWidth));
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return tier;
}
