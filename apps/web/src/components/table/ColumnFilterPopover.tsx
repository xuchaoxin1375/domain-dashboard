import type { ReactNode } from "react";
import {
  type FilterCountsExportPayload,
  filterOptionCountsAvailable,
} from "../../lib/filter-option-utils.js";
import type { PopoverWidthConfig } from "../../lib/popover-width.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";
import { FilterBottomSheet, type FilterSheetCloseReason } from "./FilterBottomSheet.js";
import { FilterExportMenu } from "./FilterExportMenu.js";
import { type ColumnFilterOption, FilterOptionList } from "./FilterOptionList.js";
import { FilterPopoverFooter } from "./FilterPopoverFooter.js";
import { useFilterPanelOverlays } from "./useFilterPanelOverlays.js";

export type { ColumnFilterOption } from "./FilterOptionList.js";

export const DEFAULT_COLUMN_FILTER_RESIZE = {
  storageKey: "filter-popover-width:column",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
} satisfies PopoverWidthConfig;

/**
 * 单字段列头值筛气泡：桌面锚定 320×380px 三段式；窄屏切换原生底部抽屉。
 * 包含表格排序条、搜索+选项排序、批量行、说明浮层、唯一滚动值清单、导出菜单与底栏。
 */
export function ColumnFilterPopover({
  columnLabel,
  fieldKey,
  anchorRef,
  narrow = false,
  options,
  selected,
  onToggle,
  onSelectionChange,
  onClear,
  onClose,
  exportCount,
  onExportCounts,
  onExportResults,
  entityNoun = "条目",
  loading = false,
  error = null,
  onRetry,
  resize = DEFAULT_COLUMN_FILTER_RESIZE,
  notice,
  sortable = false,
  sortOrder = null,
  onSortChange,
}: {
  columnLabel: string;
  fieldKey?: string;
  anchorRef: { readonly current: HTMLElement | null };
  narrow?: boolean;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  onClear: () => void;
  onClose: (reason?: PopoverDismissReason) => void;
  exportCount?: number;
  onExportCounts?: (payload: FilterCountsExportPayload) => void;
  onExportResults?: () => void;
  entityNoun?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  resize?: PopoverWidthConfig;
  notice?: ReactNode;
  sortable?: boolean;
  sortOrder?: "asc" | "desc" | null;
  onSortChange?: (order: "asc" | "desc") => void;
}) {
  const {
    exportOpen,
    helpOpen,
    exportButtonRef,
    helpButtonRef,
    toggleExport,
    toggleHelp,
    closeExport,
    closeHelp,
    closeOverlays,
    handleInnerEscape,
  } = useFilterPanelOverlays();

  const countsAvailable = !loading && !error && filterOptionCountsAvailable(options);
  const hasExport = Boolean(onExportCounts || onExportResults);
  const resultCount = exportCount ?? 0;
  const exportDisabled = !hasExport || exportCount === undefined || resultCount <= 0;
  const exportTitle = exportDisabled
    ? !hasExport
      ? "当前不支持导出"
      : `当前筛选结果没有可导出的${entityNoun}`
    : `导出当前筛选结果（${resultCount.toLocaleString("zh-CN")} 个${entityNoun}）`;
  const countsDisabled = !countsAvailable;
  const countsTitle = loading
    ? "正在加载选项"
    : error
      ? "计数不可用"
      : !countsAvailable
        ? "当前没有可导出的计数"
        : "导出当前字段各值出现次数（CSV）";
  const resultsDisabled = !onExportResults || resultCount <= 0;
  const resultsTitle =
    resultCount <= 0 ? `当前筛选结果没有可导出的${entityNoun}` : `按当前筛选导出${entityNoun}结果`;

  function handleExportCounts() {
    if (!onExportCounts) return;
    closeExport(false);
    onExportCounts({
      fieldKey: fieldKey ?? columnLabel,
      fieldLabel: columnLabel,
      options,
    });
  }

  function handleExportResults() {
    if (!onExportResults) return;
    closeExport(false);
    onExportResults();
  }

  function handleDone() {
    closeOverlays();
    onClose();
  }

  function handleSheetClose(reason: FilterSheetCloseReason) {
    closeOverlays();
    if (reason === "close") onClose();
    else onClose(reason);
  }

  const content = (
    <>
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
        narrow={narrow}
        sortable={sortable}
        sortOrder={sortOrder}
        onSortChange={onSortChange}
        helpOpen={helpOpen}
        onToggleHelp={toggleHelp}
        onCloseHelp={() => closeHelp(true)}
        helpButtonRef={helpButtonRef}
      />
      <FilterPopoverFooter
        className="column-filter-actions"
        clearDisabled={selected.length === 0}
        onClear={onClear}
        summary={selected.length > 0 ? `已选 ${selected.length} 项` : "未选择值"}
        exportCount={resultCount}
        hasExport={hasExport}
        exportDisabled={exportDisabled}
        exportTitle={exportTitle}
        exportOpen={exportOpen}
        onExportToggle={toggleExport}
        exportButtonRef={exportButtonRef}
        exportMenu={
          <FilterExportMenu
            portal={!narrow}
            anchorRef={exportButtonRef}
            resultCount={resultCount}
            entityNoun={entityNoun}
            countsDisabled={countsDisabled}
            countsTitle={countsTitle}
            resultsDisabled={resultsDisabled}
            resultsTitle={resultsTitle}
            onExportCounts={onExportCounts ? handleExportCounts : undefined}
            onExportResults={onExportResults ? handleExportResults : undefined}
          />
        }
        onDone={handleDone}
      />
    </>
  );

  if (narrow) {
    return (
      <FilterBottomSheet
        title={`筛选${columnLabel}`}
        closeLabel="关闭筛选"
        onEscapeRequest={handleInnerEscape}
        onClose={handleSheetClose}
      >
        {content}
      </FilterBottomSheet>
    );
  }

  return (
    <AnchoredPopover
      className="column-filter-panel"
      label={`筛选${columnLabel}`}
      anchorRef={anchorRef}
      maxWidth={resize.defaultWidth}
      resize={resize}
      blockDismiss={() => exportOpen || helpOpen}
      onDismiss={(reason) => {
        closeOverlays();
        onClose(reason);
      }}
    >
      {content}
    </AnchoredPopover>
  );
}
