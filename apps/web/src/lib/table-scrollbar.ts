export const TABLE_SCROLLBAR_MIN_THUMB_WIDTH = 28;
/** 横向滚动条箭头单次步进的滚动距离（px）。 */
export const TABLE_SCROLLBAR_ARROW_STEP_X = 80;
/** 纵向滚动条箭头单次步进的滚动距离（约一行高度，px）。 */
export const TABLE_SCROLLBAR_ARROW_STEP_Y = 44;

export interface TableScrollbarGeometry {
  scrollWidth: number;
  clientWidth: number;
  trackWidth: number;
  scrollLeft: number;
}

export interface TableScrollbarThumb {
  visible: boolean;
  thumbWidth: number;
  maxOffset: number;
  offset: number;
  maxScroll: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 计算代理横向滚动条滑块几何：溢出才显示，滑块宽度按可视比例计算并保留最小可拖动宽度，
 * 偏移量按 scrollLeft 在最大滚动距离中的比例映射到轨道可移动范围。
 */
export function computeTableScrollbarThumb({
  scrollWidth,
  clientWidth,
  trackWidth,
  scrollLeft,
}: TableScrollbarGeometry): TableScrollbarThumb {
  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  const width = Math.max(0, trackWidth);
  if (maxScroll <= 1 || clientWidth <= 0 || width <= 0) {
    return { visible: false, thumbWidth: 0, maxOffset: 0, offset: 0, maxScroll };
  }
  const thumbWidth = Math.min(
    width,
    Math.max(TABLE_SCROLLBAR_MIN_THUMB_WIDTH, (width * clientWidth) / scrollWidth),
  );
  const maxOffset = Math.max(0, width - thumbWidth);
  const clampedScrollLeft = clamp(scrollLeft, 0, maxScroll);
  const offset = maxOffset > 0 ? (clampedScrollLeft / maxScroll) * maxOffset : 0;
  return { visible: true, thumbWidth, maxOffset, offset, maxScroll };
}

/** 拖动滑块位移换算为 scrollLeft（deltaX 为指针水平位移，向右为正）。 */
export function scrollLeftFromThumbDrag({
  startScrollLeft,
  deltaX,
  maxScroll,
  maxOffset,
}: {
  startScrollLeft: number;
  deltaX: number;
  maxScroll: number;
  maxOffset: number;
}): number {
  if (maxOffset <= 0 || maxScroll <= 0) return clamp(startScrollLeft, 0, Math.max(0, maxScroll));
  return clamp(startScrollLeft + (deltaX / maxOffset) * maxScroll, 0, maxScroll);
}

/** 点击轨道空白处时让滑块中心对准指针，换算为对应 scrollLeft。 */
export function scrollLeftForThumbCenter({
  pointerX,
  thumbWidth,
  maxScroll,
  maxOffset,
}: {
  pointerX: number;
  thumbWidth: number;
  maxScroll: number;
  maxOffset: number;
}): number {
  if (maxOffset <= 0 || maxScroll <= 0) return 0;
  const desiredOffset = clamp(pointerX - thumbWidth / 2, 0, maxOffset);
  return clamp((desiredOffset / maxOffset) * maxScroll, 0, maxScroll);
}

/** 点击滚动条两端的步进箭头：按方向步进并夹取在最大滚动范围内。 */
export function scrollByArrowStep({
  current,
  step,
  maxScroll,
}: {
  current: number;
  step: number;
  maxScroll: number;
}): number {
  return clamp(current + step, 0, Math.max(0, maxScroll));
}
