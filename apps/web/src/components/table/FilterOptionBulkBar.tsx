import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import {
  type ColumnFilterOption,
  filterOptionIdsByCount,
  selectableFilterOptions,
} from "../../lib/filter-option-utils.js";
import { Icon } from "../../lib/icons.js";

export function FilterOptionBulkBar({
  label,
  visibleOptions,
  selected,
  loading,
  error,
  countsAvailable,
  helpOpen,
  helpButtonRef,
  helpContent,
  onSelectAll,
  onInvert,
  onDuplicates,
  onUniques,
  onToggleHelp,
}: {
  label: string;
  visibleOptions: readonly ColumnFilterOption[];
  selected: readonly string[];
  loading: boolean;
  error: boolean;
  countsAvailable: boolean;
  helpOpen: boolean;
  helpButtonRef?: RefObject<HTMLButtonElement | null>;
  helpContent?: ReactNode;
  onSelectAll: (checked: boolean) => void;
  onInvert: () => void;
  onDuplicates: () => void;
  onUniques: () => void;
  onToggleHelp: () => void;
}) {
  const selectAllRef = useRef<HTMLInputElement>(null);
  const selectedSet = new Set(selected);
  const selectable = selectableFilterOptions(visibleOptions);
  const visibleIds = selectable.map((option) => option.id);
  const selectedVisibleCount = visibleIds.reduce(
    (count, id) => (selectedSet.has(id) ? count + 1 : count),
    0,
  );
  const allSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someSelected = selectedVisibleCount > 0 && !allSelected;
  const duplicatesCount = filterOptionIdsByCount(visibleOptions, "duplicates").length;
  const uniquesCount = filterOptionIdsByCount(visibleOptions, "uniques").length;
  const bulkDisabled = loading || visibleIds.length === 0;
  const countsUnavailable = loading || error || !countsAvailable;
  const duplicatesDisabled = countsUnavailable || duplicatesCount === 0;
  const uniquesDisabled = countsUnavailable || uniquesCount === 0;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  function countActionTitle(mode: "duplicates" | "uniques"): string {
    const count = mode === "duplicates" ? duplicatesCount : uniquesCount;
    const noun = mode === "duplicates" ? "出现次数大于 1" : "出现次数等于 1";
    if (loading) return "正在加载选项";
    if (error || !countsAvailable) return "计数不可用";
    if (visibleIds.length === 0) return "当前没有可选的筛选值";
    if (count === 0) return `当前可见项中没有${noun}的选项`;
    return `选择当前可见项中${noun}的 ${count} 项`;
  }

  return (
    <fieldset className="filter-option-bulk-row" aria-label={`${label}批量选择`}>
      <label
        className={`filter-bulk-all${bulkDisabled ? " is-disabled" : ""}`}
        title={
          loading
            ? `正在加载${label}选项`
            : `全选当前显示的 ${visibleIds.length} 项（保留搜索外已选）`
        }
      >
        <input
          ref={selectAllRef}
          type="checkbox"
          checked={allSelected}
          disabled={bulkDisabled}
          aria-label={
            loading
              ? `正在加载${label}选项`
              : `全选当前显示的${label}选项，共 ${visibleIds.length} 项`
          }
          onChange={(event) => onSelectAll(event.target.checked)}
        />
        <span>全选({loading ? "…" : visibleIds.length})</span>
      </label>
      <span className="filter-bulk-sep" aria-hidden="true" />
      <button
        className="filter-bulk-link"
        type="button"
        disabled={bulkDisabled}
        title={
          loading ? "正在加载选项" : `反选当前显示的 ${visibleIds.length} 项（保留搜索外已选）`
        }
        onClick={onInvert}
      >
        反选
      </button>
      <span className="filter-bulk-sep" aria-hidden="true" />
      <button
        className="filter-bulk-link"
        type="button"
        disabled={duplicatesDisabled}
        title={countActionTitle("duplicates")}
        onClick={onDuplicates}
      >
        重复项
      </button>
      <span className="filter-bulk-sep" aria-hidden="true" />
      <button
        className="filter-bulk-link"
        type="button"
        disabled={uniquesDisabled}
        title={countActionTitle("uniques")}
        onClick={onUniques}
      >
        唯一项
      </button>
      <button
        ref={helpButtonRef}
        className={`filter-bulk-info${helpOpen ? " is-active" : ""}`}
        type="button"
        aria-label="操作说明"
        aria-expanded={helpOpen}
        title="操作说明"
        data-filter-action="toggle-help"
        onClick={onToggleHelp}
      >
        <Icon name="info" size={14} />
      </button>
      {helpOpen ? helpContent : null}
    </fieldset>
  );
}
