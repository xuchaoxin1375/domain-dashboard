import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import {
  type FilterCountsExportPayload,
  filterOptionCountsAvailable,
} from "../../lib/filter-option-utils.js";
import type { PopoverDismissReason } from "../AnchoredPopover.js";
import { FilterBottomSheet, type FilterSheetCloseReason } from "./FilterBottomSheet.js";
import { FilterExportMenu } from "./FilterExportMenu.js";
import { type ColumnFilterOption, FilterOptionList } from "./FilterOptionList.js";
import { FilterPopoverFooter } from "./FilterPopoverFooter.js";
import { useFilterPanelOverlays } from "./useFilterPanelOverlays.js";

export interface FilterGroupTab {
  key: string;
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  notice?: ReactNode;
  sortable?: boolean;
  sortOrder?: "asc" | "desc" | null;
  onSortChange?: (order: "asc" | "desc") => void;
}

/**
 * 通用窄屏多字段底部抽屉：原生 <dialog> 模态外壳 + 字段页签 + 与列头气泡共用的值清单、
 * 排序/搜索/批量/说明/导出菜单与固定底栏；清除范围为所有字段。
 */
export function FilterGroupTabsPanel({
  label,
  tabsLabel = "筛选字段",
  groups,
  onClose,
  onClearAll,
  exportCount,
  onExportCounts,
  onExportResults,
  entityNoun = "条目",
}: {
  label: string;
  tabsLabel?: string;
  groups: readonly FilterGroupTab[];
  onClose: (reason?: PopoverDismissReason) => void;
  onClearAll: () => void;
  exportCount?: number;
  onExportCounts?: (payload: FilterCountsExportPayload) => void;
  onExportResults?: () => void;
  entityNoun?: string;
}) {
  const baseId = useId();
  const [activeKey, setActiveKey] = useState(groups[0]?.key ?? "");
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
  const activeGroup = groups.find((group) => group.key === activeKey) ?? groups[0];
  const selectedCount = groups.reduce((total, group) => total + group.selected.length, 0);

  if (!activeGroup) return null;

  const activeLoading = activeGroup.loading ?? false;
  const activeError = activeGroup.error ?? null;
  const activeCountsAvailable =
    !activeLoading && !activeError && filterOptionCountsAvailable(activeGroup.options);
  const hasExport = Boolean(onExportCounts || onExportResults);
  const resultCount = exportCount ?? 0;
  const exportDisabled = !hasExport || exportCount === undefined || resultCount <= 0;
  const exportTitle = exportDisabled
    ? !hasExport
      ? "当前不支持导出"
      : `当前筛选结果没有可导出的${entityNoun}`
    : `导出当前筛选结果（${resultCount.toLocaleString("zh-CN")} 个${entityNoun}）`;
  const countsDisabled = !activeCountsAvailable;
  const countsTitle = activeLoading
    ? "正在加载选项"
    : activeError
      ? "计数不可用"
      : !activeCountsAvailable
        ? "当前没有可导出的计数"
        : "导出当前字段各值出现次数（CSV）";
  const resultsDisabled = !onExportResults || resultCount <= 0;
  const resultsTitle =
    resultCount <= 0 ? `当前筛选结果没有可导出的${entityNoun}` : `按当前筛选导出${entityNoun}结果`;

  function tabId(key: string) {
    return `${baseId}-tab-${key}`;
  }

  function panelId(key: string) {
    return `${baseId}-panel-${key}`;
  }

  function selectGroup(key: string) {
    if (key === activeKey) return;
    setActiveKey(key);
    closeOverlays();
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % groups.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + groups.length) % groups.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = groups.length - 1;
    if (nextIndex === null) return;
    const nextGroup = groups[nextIndex];
    if (!nextGroup) return;
    event.preventDefault();
    selectGroup(nextGroup.key);
    window.requestAnimationFrame(() => {
      document.getElementById(tabId(nextGroup.key))?.focus();
    });
  }

  function handleExportCounts() {
    if (!onExportCounts || !activeGroup) return;
    closeExport(false);
    onExportCounts({
      fieldKey: activeGroup.key,
      fieldLabel: activeGroup.label,
      options: activeGroup.options,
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

  return (
    <FilterBottomSheet
      title={label}
      closeLabel="关闭筛选"
      onEscapeRequest={handleInnerEscape}
      onClose={handleSheetClose}
    >
      <div className="import-tabs filter-group-tabs" role="tablist" aria-label={tabsLabel}>
        {groups.map((group, index) => (
          <button
            key={group.key}
            id={tabId(group.key)}
            className="import-tab"
            type="button"
            role="tab"
            aria-selected={activeGroup.key === group.key}
            aria-controls={panelId(group.key)}
            tabIndex={activeGroup.key === group.key ? 0 : -1}
            onClick={() => selectGroup(group.key)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
          >
            {group.label}
            {group.selected.length > 0 ? (
              <span className="import-tab-count">{group.selected.length}</span>
            ) : null}
          </button>
        ))}
      </div>
      {groups.map((group) => {
        const isActive = activeGroup.key === group.key;
        return (
          <div
            key={group.key}
            className="filter-group-tabpanel"
            id={panelId(group.key)}
            role="tabpanel"
            aria-labelledby={tabId(group.key)}
            hidden={!isActive}
          >
            <FilterOptionList
              label={group.label}
              options={group.options}
              selected={group.selected}
              onToggle={group.onToggle}
              onSelectionChange={group.onSelectionChange}
              loading={group.loading}
              error={group.error}
              onRetry={group.onRetry}
              notice={group.notice}
              narrow
              active={isActive}
              sortable={group.sortable}
              sortOrder={group.sortOrder}
              onSortChange={group.onSortChange}
              helpOpen={isActive && helpOpen}
              onToggleHelp={toggleHelp}
              onCloseHelp={() => closeHelp(true)}
              helpButtonRef={isActive ? helpButtonRef : undefined}
            />
          </div>
        );
      })}
      <FilterPopoverFooter
        className="filter-group-actions"
        clearDisabled={selectedCount === 0}
        onClear={onClearAll}
        summary={selectedCount > 0 ? `已选 ${selectedCount} 项` : "未选择值"}
        exportCount={resultCount}
        hasExport={hasExport}
        exportDisabled={exportDisabled}
        exportTitle={exportTitle}
        exportOpen={exportOpen}
        onExportToggle={toggleExport}
        exportButtonRef={exportButtonRef}
        exportMenu={
          <FilterExportMenu
            portal={false}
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
    </FilterBottomSheet>
  );
}
