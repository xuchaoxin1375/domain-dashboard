export type FilterSelectionMode = "select" | "deselect" | "invert";

/** 对给定可见选项批量选择/取消/反选；不在 visible 中的已选值保持不变。 */
export function applyFilterSelection(
  selected: readonly string[],
  visible: readonly string[],
  mode: FilterSelectionMode,
): string[] {
  const next = new Set(selected);
  for (const id of visible) {
    if (mode === "select") next.add(id);
    else if (mode === "deselect") next.delete(id);
    else if (next.has(id)) next.delete(id);
    else next.add(id);
  }
  return [...next];
}
