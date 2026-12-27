import { type RefObject, useEffect, useState } from "react";

export type ToolbarTier = "compact" | "medium" | "wide";

export interface ToolbarTierThresholds {
  medium: number;
  wide: number;
}

/** 域名页实测阈值：≥740px 单行可容纳条件筛选与显示选项，≥920px 还可容纳视图切换。 */
export const DEFAULT_TOOLBAR_TIER_THRESHOLDS: ToolbarTierThresholds = {
  medium: 740,
  wide: 920,
};

export const TOOLBAR_MEDIUM_MIN_WIDTH = DEFAULT_TOOLBAR_TIER_THRESHOLDS.medium;
export const TOOLBAR_WIDE_MIN_WIDTH = DEFAULT_TOOLBAR_TIER_THRESHOLDS.wide;

export function resolveToolbarTier(
  width: number | null | undefined,
  thresholds: ToolbarTierThresholds = DEFAULT_TOOLBAR_TIER_THRESHOLDS,
): ToolbarTier {
  if (typeof width !== "number" || !Number.isFinite(width)) return "compact";
  if (width >= thresholds.wide) return "wide";
  if (width >= thresholds.medium) return "medium";
  return "compact";
}

/** 按工具栏实际像素宽度分档，容器因侧栏折叠/展开变宽时自动露出更多常用操作。 */
export function useToolbarTier(
  ref: RefObject<HTMLElement | null>,
  thresholds: ToolbarTierThresholds = DEFAULT_TOOLBAR_TIER_THRESHOLDS,
): ToolbarTier {
  const [tier, setTier] = useState<ToolbarTier>("compact");
  const [element, setElement] = useState<HTMLElement | null>(null);
  const { medium, wide } = thresholds;

  // 页面在数据加载完成后才挂载工具栏，ref.current 可能在首轮 effect 之后才出现；
  // 每次提交后同步实际节点，节点或阈值变化时再建立 ResizeObserver。
  useEffect(() => {
    const current = ref.current;
    setElement((previous) => (previous === current ? previous : current));
  });

  useEffect(() => {
    if (!element) return;
    const activeThresholds = { medium, wide };
    const update = () => setTier(resolveToolbarTier(element.clientWidth, activeThresholds));
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, medium, wide]);

  return tier;
}
