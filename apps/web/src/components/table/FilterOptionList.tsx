import { type ReactNode, useId, useRef, useState } from "react";
import { applyFilterSelection } from "../../lib/filter-selection.js";
import { Icon } from "../../lib/icons.js";
import { FilterOptionRow } from "./FilterOptionRow.js";

export interface ColumnFilterOption {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
  disabledReason?: string;
}

/**
 * 列头/窄屏筛选共用的值清单：固定图标化操作栏（全选/反选）与搜索框、唯一滚动的复选值清单。
 * 全选/反选只作用于当前搜索可见的可选选项；单行悬停或键盘聚焦时提供“仅看此项”快捷筛选。
 * 清除筛选统一位于底栏左下角，由 FilterPopoverFooter 提供。
 */
export function FilterOptionList({
  label,
  options,
  selected,
  onToggle,
  onSelectionChange,
  loading = false,
  error = null,
  onRetry,
  notice,
}: {
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  notice?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listBodyRef = useRef<HTMLDivElement>(null);
  const selectedSet = new Set(selected);
  // 只读加载态不渲染回退/全量选项；数据就绪后再一次性给出最终清单，避免选项数量与加载行
  // 在勾选刷新时来回插入/移除造成布局跳动。错误态仍保留可勾选的回退清单。
  const showLoading = loading && !error;
  const needle = query.trim().toLowerCase();
  const visibleOptions = needle
    ? options.filter(
        (option) =>
          option.label.toLowerCase().includes(needle) || option.id.toLowerCase().includes(needle),
      )
    : options;
  const selectableVisibleOptions = visibleOptions.filter((option) => !option.disabled);
  const selectableVisibleIds = selectableVisibleOptions.map((option) => option.id);
  const visibleSelectedCount = selectableVisibleIds.reduce(
    (count, id) => (selectedSet.has(id) ? count + 1 : count),
    0,
  );
  const allVisibleSelected =
    selectableVisibleIds.length > 0 && visibleSelectedCount === selectableVisibleIds.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;
  const emptyMessage =
    options.length === 0
      ? "当前范围内没有可选值"
      : needle && visibleOptions.length === 0
        ? "没有匹配的选项"
        : null;

  function updateQuery(next: string) {
    setQuery(next);
    // 搜索词变化时回到列表顶部，避免停留在旧结果的滚动位置看不到前几条匹配项。
    if (listBodyRef.current) listBodyRef.current.scrollTop = 0;
  }

  return (
    <>
      <fieldset
        className="filter-option-actions"
        aria-label={`${label}快捷操作`}
        disabled={showLoading}
      >
        <label
          className={`filter-option-action filter-option-action-all${showLoading || selectableVisibleIds.length === 0 ? " is-disabled" : ""}`}
          title={
            showLoading
              ? `正在加载${label}选项`
              : `全选当前显示的${label}选项（${selectableVisibleIds.length} 项）`
          }
        >
          <input
            type="checkbox"
            checked={allVisibleSelected}
            disabled={showLoading || selectableVisibleIds.length === 0}
            ref={(element) => {
              if (element) element.indeterminate = someVisibleSelected;
            }}
            aria-label={
              showLoading
                ? `正在加载${label}选项`
                : `全选当前显示的${label}选项，共 ${selectableVisibleIds.length} 项`
            }
            onChange={(event) =>
              onSelectionChange(
                applyFilterSelection(
                  selected,
                  selectableVisibleIds,
                  event.target.checked ? "select" : "deselect",
                ),
              )
            }
          />
          <span>全选({showLoading ? "…" : selectableVisibleIds.length})</span>
        </label>
        <button
          className="filter-option-action"
          type="button"
          disabled={showLoading || selectableVisibleIds.length === 0}
          title={showLoading ? "正在加载选项" : `反选当前显示的 ${selectableVisibleIds.length} 项`}
          onClick={() =>
            onSelectionChange(applyFilterSelection(selected, selectableVisibleIds, "invert"))
          }
        >
          <Icon name="swap" size={14} /> 反选
        </button>
      </fieldset>
      <div className="column-filter-search">
        <span className="column-filter-search-icon" aria-hidden="true">
          <Icon name="search" size={14} />
        </span>
        <label className="sr-only" htmlFor={searchId}>
          搜索{label}选项
        </label>
        <input
          id={searchId}
          ref={inputRef}
          type="search"
          className="column-filter-search-input"
          placeholder="搜索选项"
          value={query}
          autoComplete="off"
          onChange={(event) => updateQuery(event.target.value)}
        />
        {query ? (
          <button
            className="column-filter-search-clear"
            type="button"
            aria-label={`清除${label}选项搜索`}
            onClick={() => {
              updateQuery("");
              window.requestAnimationFrame(() => inputRef.current?.focus());
            }}
          >
            <Icon name="x" size={13} />
          </button>
        ) : null}
      </div>
      {notice ? (
        <div className="filter-layer-note" role="note">
          <Icon name="info" size={14} />
          <span>{notice}</span>
        </div>
      ) : null}
      {error ? (
        <div className="column-filter-error" role="alert">
          <span>{error}</span>
          {onRetry ? (
            <button className="btn btn-secondary btn-sm" type="button" onClick={onRetry}>
              重试
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="popover-body filter-option-body" ref={listBodyRef}>
        {showLoading ? (
          <div className="column-filter-status filter-option-state" role="status">
            <Icon name="loader" size={13} className="spin" /> 正在加载出现次数…
          </div>
        ) : emptyMessage ? (
          <p className="column-filter-empty filter-option-state">{emptyMessage}</p>
        ) : (
          <div className="filter-option-list">
            {visibleOptions.map((option) => (
              <FilterOptionRow
                key={option.id}
                label={label}
                optionId={option.id}
                optionLabel={option.label}
                countLabel={
                  !error && typeof option.count === "number"
                    ? option.count.toLocaleString("zh-CN")
                    : ""
                }
                checked={selectedSet.has(option.id)}
                disabled={option.disabled}
                disabledReason={option.disabledReason}
                onToggle={() => onToggle(option.id)}
                onOnly={() => onSelectionChange([option.id])}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
