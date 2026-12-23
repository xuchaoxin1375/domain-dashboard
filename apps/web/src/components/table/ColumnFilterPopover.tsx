import type { PopoverWidthConfig } from "../../lib/popover-width.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";
import { type ColumnFilterOption, FilterOptionList } from "./FilterOptionList.js";
import { FilterPopoverFooter } from "./FilterPopoverFooter.js";

export type { ColumnFilterOption } from "./FilterOptionList.js";

const COLUMN_FILTER_RESIZE = {
  storageKey: "domain-dashboard.filter-popover-width:column",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
} satisfies PopoverWidthConfig;

/**
 * 列头筛选气泡：无重复标题，头部是图标化快捷操作（全选/反选），紧接固定搜索与
 * 唯一滚动的复选值清单，底栏左侧清除筛选、右侧导出计数与“完成”。勾选即时生效。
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
  exportCount,
  onExport,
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
  exportCount: number;
  onExport: () => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  return (
    <AnchoredPopover
      className="column-filter-panel"
      label={`筛选${columnLabel}`}
      anchorRef={anchorRef}
      maxWidth={COLUMN_FILTER_RESIZE.defaultWidth}
      resize={COLUMN_FILTER_RESIZE}
      onDismiss={(reason) => onClose(reason)}
    >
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
      <FilterPopoverFooter
        className="column-filter-actions"
        clearDisabled={selected.length === 0}
        onClear={onClear}
        summary={selected.length > 0 ? `已选 ${selected.length} 项` : "未选择值"}
        exportCount={exportCount}
        onExport={onExport}
        onDone={() => onClose()}
      />
    </AnchoredPopover>
  );
}
