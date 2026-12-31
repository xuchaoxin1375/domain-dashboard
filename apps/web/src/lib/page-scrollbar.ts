export const PAGE_SCROLLBAR_MIN_THUMB_HEIGHT = 28;

export interface PageScrollbarGeometry {
  scrollHeight: number;
  clientHeight: number;
  trackHeight: number;
  scrollTop: number;
}

export interface PageScrollbarThumb {
  visible: boolean;
  thumbHeight: number;
  maxOffset: number;
  offset: number;
  maxScroll: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 计算页面右沿纵向滚动条滑块几何：页面可滚动才显示，滑块高度按可视比例计算并保留最小可拖动高度，
 * 偏移量按 scrollTop 在最大滚动距离中的比例映射到轨道可移动范围。
 */
export function computePageScrollbarThumb({
  scrollHeight,
  clientHeight,
  trackHeight,
  scrollTop,
}: PageScrollbarGeometry): PageScrollbarThumb {
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const height = Math.max(0, trackHeight);
  if (maxScroll <= 1 || clientHeight <= 0 || height <= 0) {
    return { visible: false, thumbHeight: 0, maxOffset: 0, offset: 0, maxScroll };
  }
  const thumbHeight = Math.min(
    height,
    Math.max(PAGE_SCROLLBAR_MIN_THUMB_HEIGHT, (height * clientHeight) / scrollHeight),
  );
  const maxOffset = Math.max(0, height - thumbHeight);
  const clampedScrollTop = clamp(scrollTop, 0, maxScroll);
  const offset = maxOffset > 0 ? (clampedScrollTop / maxScroll) * maxOffset : 0;
  return { visible: true, thumbHeight, maxOffset, offset, maxScroll };
}

/** 拖动滑块位移换算为 scrollTop（deltaY 为指针纵向位移，向下为正）。 */
export function scrollTopFromThumbDrag({
  startScrollTop,
  deltaY,
  maxScroll,
  maxOffset,
}: {
  startScrollTop: number;
  deltaY: number;
  maxScroll: number;
  maxOffset: number;
}): number {
  if (maxOffset <= 0 || maxScroll <= 0) return clamp(startScrollTop, 0, Math.max(0, maxScroll));
  return clamp(startScrollTop + (deltaY / maxOffset) * maxScroll, 0, maxScroll);
}

/** 点击轨道空白处时让滑块中心对准指针，换算为对应 scrollTop。 */
export function scrollTopForThumbCenter({
  pointerY,
  thumbHeight,
  maxScroll,
  maxOffset,
}: {
  pointerY: number;
  thumbHeight: number;
  maxScroll: number;
  maxOffset: number;
}): number {
  if (maxOffset <= 0 || maxScroll <= 0) return 0;
  const desiredOffset = clamp(pointerY - thumbHeight / 2, 0, maxOffset);
  return clamp((desiredOffset / maxOffset) * maxScroll, 0, maxScroll);
}
