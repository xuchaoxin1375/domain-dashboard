import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";
import { type ColumnFilterOption, FilterOptionList } from "./FilterOptionList.js";

export type { ColumnFilterOption } from "./FilterOptionList.js";

/** 列头筛选气泡：固定标题 + 统一搜索 + 全选/反选 + 唯一滚动复选值清单 + 固定“清空”底栏，勾选即时生效。 */
export function ColumnFilterPopover({
  columnLabel,
  anchorRef,
  options,
  selected,
  onToggle,
  onSelectionChange,
  onClear,
  onClose,
  loading = false,
  error = null,
  onRetry,
}: {
  columnLabel: string;
  anchorRef: { readonly current: HTMLElement | null };
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  onClear: () => void;
  onClose: (reason?: PopoverDismissReason) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  return (
    <AnchoredPopover
      className="column-filter-panel"
      label={`筛选${columnLabel}`}
      anchorRef={anchorRef}
      maxWidth={320}
      onDismiss={(reason) => onClose(reason)}
    >
      <div className="panel-title column-filter-title">
        <span>筛选 · {columnLabel}</span>
      </div>
      <div className="popover-body column-filter-body">
        <FilterOptionList
          label={columnLabel}
          options={options}
          selected={selected}
          onToggle={onToggle}
          onSelectionChange={onSelectionChange}
          loading={loading}
          error={error}
          onRetry={onRetry}
        />
      </div>
      <div className="panel-actions column-filter-actions">
        <span className="column-filter-selected">
          {selected.length > 0 ? `已选 ${selected.length} 项` : "未选择值"}
        </span>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={selected.length === 0}
          onClick={onClear}
        >
          清空
        </button>
      </div>
    </AnchoredPopover>
  );
}
