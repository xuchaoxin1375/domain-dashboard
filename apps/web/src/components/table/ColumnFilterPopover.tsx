import type { ReactNode } from "react";
import type { PopoverWidthConfig } from "../../lib/popover-width.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";
import { type ColumnFilterOption, FilterOptionList } from "./FilterOptionList.js";
import { FilterPopoverFooter } from "./FilterPopoverFooter.js";

export type { ColumnFilterOption } from "./FilterOptionList.js";

export const DEFAULT_COLUMN_FILTER_RESIZE = {
  storageKey: "filter-popover-width:column",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
} satisfies PopoverWidthConfig;

/**
 * 通用列头值筛气泡：固定外框与唯一滚动值清单，底栏清除筛选、可选导出计数与完成。
 * 宿主按需传入 resize 存储配置、导出回调与层重叠说明；无重复标题。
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
  entityNoun = "条目",
  loading = false,
  error = null,
  onRetry,
  resize = DEFAULT_COLUMN_FILTER_RESIZE,
  notice,
}: {
  columnLabel: string;
  anchorRef: { readonly current: HTMLElement | null };
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  onClear: () => void;
  onClose: (reason?: PopoverDismissReason) => void;
  exportCount?: number;
  onExport?: () => void;
  entityNoun?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  resize?: PopoverWidthConfig;
  notice?: ReactNode;
}) {
  return (
    <AnchoredPopover
      className="column-filter-panel"
      label={`筛选${columnLabel}`}
      anchorRef={anchorRef}
      maxWidth={resize.defaultWidth}
      resize={resize}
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
        notice={notice}
      />
      <FilterPopoverFooter
        className="column-filter-actions"
        clearDisabled={selected.length === 0}
        onClear={onClear}
        summary={selected.length > 0 ? `已选 ${selected.length} 项` : "未选择值"}
        exportCount={exportCount}
        onExport={onExport}
        entityNoun={entityNoun}
        onDone={() => onClose()}
      />
    </AnchoredPopover>
  );
}
