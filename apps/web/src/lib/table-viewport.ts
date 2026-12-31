export const TABLE_SCROLL_MIN_VIEWPORT_HEIGHT = 180;
/** 滚动条独立槽位（含 1px 细边与 6px 滑块）宽/高（px），与 styles.css 的 `.table-overlay-lane` 保持一致。 */
export const TABLE_SCROLL_LANE = 16;
export const TABLE_SCROLL_VIEWPORT_BOTTOM_GAP = 24;

export interface TableScrollMaxHeightInput {
  /** 视口高度（window.innerHeight）。 */
  viewportHeight: number;
  /** 固定顶栏高度（--topbar-h）。 */
  topbarHeight: number;
  /** 卡片内除滚动区外的固定高度（表尾、卡内批量条、边框、横向滑块行等）。 */
  footerHeight: number;
  /** 卡片下方在纵向滚动区域内额外占用的高度（如页脚说明行；不含 bottomGap）。 */
  belowCardHeight?: number;
  /** 吸顶工具栏及其下间距高度；仅工具栏实际 sticky 时计入。 */
  stickyDockHeight?: number;
  /** 滚动区底部与视口底部之间保留的空隙。 */
  bottomGap?: number;
}

/**
 * 计算表格独立滚动区（`.table-scroll`）的最大高度：
 * 取“视口高度 - 固定顶栏 - 卡片固定部分 - 卡片下方内容 - 吸顶工具栏（含下间距）- 底部留白”，
 * 让表格区尽量高（约满屏可见多行）并在页面滚动到底时停在吸顶工具栏下方，
 * 不遮住表格吸顶表头与纵向滚动条顶部；内容不足该高度时按内容自然高度显示。
 */
/** 卡片下方仅视为页脚说明行的小尾巴阈值（px）；更长视为独立区块，不参与扣除。 */
export const TABLE_BELOW_CARD_FOOTNOTE_LIMIT = 96;

/**
 * 卡片下方到 .main-inner 底部之间只有页脚说明行这类小尾巴时，才把它计入滚动区高度扣除；
 * 卡片下方还有独立区块（如批次详情的后续分区）时返回 0，避免表格被压到最小高度。
 */
export function resolveBelowCardHeight(rawHeight: number): number {
  if (!Number.isFinite(rawHeight) || rawHeight <= 0) return 0;
  return rawHeight <= TABLE_BELOW_CARD_FOOTNOTE_LIMIT ? rawHeight : 0;
}

export function computeTableScrollMaxHeight({
  viewportHeight,
  topbarHeight,
  footerHeight,
  belowCardHeight = 0,
  stickyDockHeight = 0,
  bottomGap = TABLE_SCROLL_VIEWPORT_BOTTOM_GAP,
}: TableScrollMaxHeightInput): number {
  if (!Number.isFinite(viewportHeight) || !Number.isFinite(topbarHeight)) {
    return TABLE_SCROLL_MIN_VIEWPORT_HEIGHT;
  }
  const belowCard = Number.isFinite(belowCardHeight) ? Math.max(0, belowCardHeight) : 0;
  const stickyDock = Number.isFinite(stickyDockHeight) ? Math.max(0, stickyDockHeight) : 0;
  const available =
    viewportHeight - topbarHeight - footerHeight - belowCard - stickyDock - bottomGap;
  return Math.max(TABLE_SCROLL_MIN_VIEWPORT_HEIGHT, Math.floor(available));
}
