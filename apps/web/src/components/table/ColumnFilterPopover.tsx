import { Icon } from "../../lib/icons.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";
import { type ColumnFilterOption, FilterOptionList } from "./FilterOptionList.js";

export type { ColumnFilterOption } from "./FilterOptionList.js";

/**
 * 列头筛选气泡：无重复标题，头部直接是图标化快捷操作（全选/反选/清空），紧接固定搜索与
 * 唯一滚动的复选值清单，底栏显示已选摘要与“完成”。勾选即时生效。
 */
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
      <FilterOptionList
        label={columnLabel}
        options={options}
        selected={selected}
        onToggle={onToggle}
        onSelectionChange={onSelectionChange}
        onClear={onClear}
        loading={loading}
        error={error}
        onRetry={onRetry}
      />
      <div className="panel-actions column-filter-actions">
        <span className="column-filter-selected" aria-live="polite">
          {selected.length > 0 ? `已选 ${selected.length} 项` : "未选择值"}
        </span>
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => onClose()}>
          <Icon name="check" size={13} /> 完成
        </button>
      </div>
    </AnchoredPopover>
  );
}
