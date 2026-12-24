export interface ColumnFilterOption {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
  disabledReason?: string;
}

export type OptionSortField = "name" | "count";
export type OptionSortDir = "asc" | "desc";

export interface OptionSortState {
  field: OptionSortField;
  dir: OptionSortDir;
}

export interface FilterCountsExportPayload {
  fieldKey: string;
  fieldLabel: string;
  options: readonly ColumnFilterOption[];
}

/** 过滤出标签或 ID 包含当前搜索词的选项；顺序保持不变。 */
export function filterVisibleFilterOptions<T extends Pick<ColumnFilterOption, "id" | "label">>(
  options: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...options];
  return options.filter(
    (option) =>
      option.label.toLowerCase().includes(needle) || option.id.toLowerCase().includes(needle),
  );
}

/**
 * 按选项排序状态返回新数组；未指定排序（原序）时严格保持传入顺序。
 * 名称使用中文环境本地化比较；计数按出现次数排序；并列使用标签与稳定 ID 作为次序。
 */
export function sortFilterOptions<T extends Pick<ColumnFilterOption, "id" | "label" | "count">>(
  options: readonly T[],
  sort: OptionSortState | null,
): T[] {
  if (!sort) return [...options];
  const direction = sort.dir === "asc" ? 1 : -1;
  return [...options].sort((left, right) => {
    if (sort.field === "count") {
      const diff = (left.count ?? 0) - (right.count ?? 0);
      if (diff !== 0) return diff * direction;
    }
    const labelDiff = left.label.localeCompare(right.label, "zh-CN");
    if (labelDiff !== 0) return labelDiff * (sort.field === "name" ? direction : 1);
    return left.id.localeCompare(right.id, "zh-CN");
  });
}

/** 当前字段的计数是否全部可用且至少有一个选项。 */
export function filterOptionCountsAvailable(
  options: readonly Pick<ColumnFilterOption, "count">[],
): boolean {
  return (
    options.length > 0 &&
    options.every(
      (option) =>
        typeof option.count === "number" && Number.isFinite(option.count) && option.count >= 0,
    )
  );
}

/** 当前搜索可见且未禁用的选项。 */
export function selectableFilterOptions<T extends Pick<ColumnFilterOption, "disabled">>(
  options: readonly T[],
): T[] {
  return options.filter((option) => !option.disabled);
}

/** 重复项 = 出现次数 > 1；唯一项 = 出现次数 = 1；只从传入的可见选项里挑选。 */
export function filterOptionIdsByCount(
  visibleOptions: readonly ColumnFilterOption[],
  mode: "duplicates" | "uniques",
): string[] {
  return selectableFilterOptions(visibleOptions)
    .filter((option) => {
      if (typeof option.count !== "number") return false;
      return mode === "duplicates" ? option.count > 1 : option.count === 1;
    })
    .map((option) => option.id);
}
