/**
 * 切换指定条目的勾选状态；不在 ids 中的已选项保持不变。
 * 用于“反选当前页”：只反转当前页可见条目，跨页/筛选外已选不被清除。
 */
export function invertSelectionIds<T>(selected: ReadonlySet<T>, ids: readonly T[]): Set<T> {
  const next = new Set(selected);
  for (const id of ids) {
    if (next.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}
