/**
 * 切换目标条目的勾选状态：目标全部已选时移除，否则补齐全部目标；目标外的已选保持不变。
 * 用于“本页全选/取消”与“当前筛选结果全选/取消”等显式作用域动作。
 */
export function toggleSelectionIds<T>(selected: ReadonlySet<T>, ids: readonly T[]): Set<T> {
  const next = new Set(selected);
  if (ids.length === 0) return next;
  const allSelected = ids.every((id) => next.has(id));
  if (allSelected) {
    for (const id of ids) next.delete(id);
  } else {
    for (const id of ids) next.add(id);
  }
  return next;
}

/**
 * 切换指定条目的勾选状态；不在 ids 中的已选项保持不变。
 * 用于“反选本页/反选当前筛选结果”：只反转目标条目，跨页/筛选外已选不被清除。
 */
export function invertSelectionIds<T>(selected: ReadonlySet<T>, ids: readonly T[]): Set<T> {
  const next = new Set(selected);
  for (const id of ids) {
    if (next.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** 以目标条目替换整个已选集合（用于“仅选当前筛选结果”）。 */
export function replaceSelectionIds<T>(ids: readonly T[]): Set<T> {
  return new Set(ids);
}

export interface SelectionSummary {
  total: number;
  inFilter: number;
  outside: number;
  allFilteredSelected: boolean;
}

/** 汇总已选集合与当前筛选结果集合的关系：当前筛选内/外计数与全选状态。 */
export function summarizeSelection<T>(
  selected: ReadonlySet<T>,
  filteredIds: readonly T[],
): SelectionSummary {
  let inFilter = 0;
  for (const id of filteredIds) {
    if (selected.has(id)) inFilter += 1;
  }
  const total = selected.size;
  const outside = Math.max(0, total - inFilter);
  return {
    total,
    inFilter,
    outside,
    allFilteredSelected: filteredIds.length > 0 && inFilter === filteredIds.length,
  };
}
