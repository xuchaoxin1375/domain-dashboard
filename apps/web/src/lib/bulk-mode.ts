export type BulkEntryOrigin = "inline" | "more";

export type BulkGuideListState = "ready" | "loading" | "error" | "empty";

export type BulkEntryFocusTarget = "inline" | "more";

export interface BulkModeState {
  guideOpen: boolean;
  selectedCount: number;
}

export interface ResolvedBulkModeState {
  /** 批量态：显示常驻复选框与批量浮条。 */
  active: boolean;
  /** 零选中引导态：浮条显示选择引导并禁用批量动作。 */
  guide: boolean;
}

export function resolveBulkModeState({
  guideOpen,
  selectedCount,
}: BulkModeState): ResolvedBulkModeState {
  const active = guideOpen || selectedCount > 0;
  return { active, guide: active && selectedCount === 0 };
}

export function resolveBulkEntryFocusTarget({
  origin,
  inlineConnected,
  moreConnected,
}: {
  origin: BulkEntryOrigin | null;
  inlineConnected: boolean;
  moreConnected: boolean;
}): BulkEntryFocusTarget | null {
  if (origin === "more") {
    if (moreConnected) return "more";
    return inlineConnected ? "inline" : null;
  }
  if (inlineConnected) return "inline";
  return moreConnected ? "more" : null;
}

export function bulkGuideDisabledReason(objectNoun: string): string {
  return `请先选择${objectNoun}`;
}

export function shouldOverflowBulkActions({
  availableWidth,
  summaryWidth,
  scopeWidth = 0,
  actionsWidth,
  collapseWidth = 0,
  gap = 14,
  padding = 0,
  border = 0,
}: {
  availableWidth: number;
  summaryWidth: number;
  scopeWidth?: number;
  actionsWidth: number;
  collapseWidth?: number;
  gap?: number;
  padding?: number;
  border?: number;
}): boolean {
  const actionsGroupWidth = actionsWidth + (collapseWidth > 0 ? 4 + collapseWidth : 0);
  const pieceWidths = [summaryWidth, ...(scopeWidth > 0 ? [scopeWidth] : []), actionsGroupWidth];
  const inlineWidth =
    pieceWidths.reduce((sum, width) => sum + width, 0) +
    gap * Math.max(0, pieceWidths.length - 1) +
    padding +
    border;
  return inlineWidth > availableWidth + 0.5;
}

export function bulkGuideSubText({
  state,
  objectNoun,
  cardView = false,
}: {
  state: BulkGuideListState;
  objectNoun: string;
  cardView?: boolean;
}): string {
  switch (state) {
    case "loading":
      return `正在读取列表，加载完成并选择${objectNoun}后可用`;
    case "error":
      return `列表加载失败，重试并选择${objectNoun}后可用`;
    case "empty":
      return `当前没有可选择的${objectNoun}，调整或清除筛选后再选择`;
    case "ready":
      return cardView
        ? `勾选卡片，或使用“选择范围”选择要操作的${objectNoun}`
        : `勾选行，或使用“选择范围”选择要操作的${objectNoun}`;
  }
}
