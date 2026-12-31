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

/** 仅保留仍存在于 existingIds 中的已选项，用于加载数据后的失效项裁剪。 */
export function retainSelectionIds<T>(
  selected: ReadonlySet<T>,
  existingIds: ReadonlySet<T>,
): Set<T> {
  const next = new Set<T>();
  for (const id of selected) {
    if (existingIds.has(id)) next.add(id);
  }
  return next;
}

/** 从当前已选移除指定 ID，保留其余选择（含恢复期间新增的选择）。 */
export function removeSelectionIds<T>(
  selected: ReadonlySet<T>,
  idsToRemove: ReadonlySet<T>,
): Set<T> {
  const next = new Set(selected);
  for (const id of idsToRemove) next.delete(id);
  return next;
}

/**
 * 按当前作用域拆分已选集合：inScope 保持 scopeIds 顺序，outside 为作用域外仍保留的已选。
 * 用于“当前筛选内已选参与本次、筛选外已选不参与”的批量动作与摘要。
 */
export function partitionSelection<T>(
  selected: ReadonlySet<T>,
  scopeIds: readonly T[],
): { inScope: T[]; outside: T[] } {
  const scopeSet = new Set(scopeIds);
  return {
    inScope: scopeIds.filter((id) => selected.has(id)),
    outside: [...selected].filter((id) => !scopeSet.has(id)),
  };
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

export interface SelectionScopeEffectCounts {
  filteredCount: number;
  selectedInFilter: number;
  allFilteredSelected: boolean;
  pageCount: number;
  selectedOnPage: number;
  selectedOutside: number;
}

export interface SelectionScopeEffectTexts {
  toggleFiltered: string;
  invertPage: string;
  invertFiltered: string;
  invertAll: string;
  selectOnlyFiltered: string;
}

/** 指定范围内尚未选中的数量；用于全部反选等动作展示扣除已选后的剩余数量。 */
export function remainingSelectionCount(total: number, selected: number): number {
  const current = Math.max(0, Math.min(selected, total));
  return Math.max(0, total - current);
}

/** 反选动作的结果说明：括号中的范围总数不变，这里说明当前已选与操作后增减。 */
function invertScopeDescription(scopeLabel: string, total: number, selected: number) {
  const current = Math.max(0, Math.min(selected, total));
  if (current === 0) return `${scopeLabel}已选 0 条：将选中全部 ${total} 条`;
  if (current >= total) return `${scopeLabel}已选 ${total} 条：将全部取消`;
  return `${scopeLabel}已选 ${current} 条：取消 ${current} 条，选中其余 ${total - current} 条`;
}

/** 选择范围菜单的动作结果说明：范围总数仍在按钮标签括号中，副文案说明当前已选与实际增减。 */
export function describeSelectionScopeEffects({
  filteredCount,
  selectedInFilter,
  allFilteredSelected,
  pageCount,
  selectedOnPage,
  selectedOutside,
}: SelectionScopeEffectCounts): SelectionScopeEffectTexts {
  const currentInFilter = Math.max(0, Math.min(selectedInFilter, filteredCount));
  const remainingFiltered = remainingSelectionCount(filteredCount, currentInFilter);
  return {
    toggleFiltered: allFilteredSelected
      ? `筛选内已选 ${currentInFilter} 条，将全部取消`
      : `筛选内已选 ${currentInFilter} 条，将新增选中 ${remainingFiltered} 条`,
    invertPage: invertScopeDescription("本页", pageCount, selectedOnPage),
    invertFiltered: invertScopeDescription("筛选内", filteredCount, currentInFilter),
    invertAll: `扣除已选 ${currentInFilter} 条，选中其余 ${remainingFiltered} 条`,
    selectOnlyFiltered: `将移除筛选外已选 ${selectedOutside} 条`,
  };
}
