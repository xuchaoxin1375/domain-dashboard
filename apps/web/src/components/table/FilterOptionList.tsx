import { useId, useState } from "react";
import { applyFilterSelection } from "../../lib/filter-selection.js";
import { Icon } from "../../lib/icons.js";

export interface ColumnFilterOption {
  id: string;
  label: string;
  count?: number;
}

/** 列头/窄屏筛选共用的值清单：统一搜索框、全选/反选、加载/错误状态、复选值清单与出现次数。 */
export function FilterOptionList({
  label,
  options,
  selected,
  onToggle,
  onSelectionChange,
  loading = false,
  error = null,
  onRetry,
}: {
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const selectedSet = new Set(selected);
  // 只读加载态不渲染回退/全量选项；数据就绪后再一次性给出最终清单，避免选项数量与加载行
  // 在勾选刷新时来回插入/移除造成布局跳动。错误态仍保留可勾选的回退清单。
  const showLoading = loading && !error;
  const showOptions = !showLoading;
  const needle = query.trim().toLowerCase();
  const visibleOptions = needle
    ? options.filter(
        (option) =>
          option.label.toLowerCase().includes(needle) || option.id.toLowerCase().includes(needle),
      )
    : options;
  const visibleIds = visibleOptions.map((option) => option.id);
  const visibleSelectedCount = visibleIds.reduce(
    (count, id) => (selectedSet.has(id) ? count + 1 : count),
    0,
  );
  const allVisibleSelected = visibleIds.length > 0 && visibleSelectedCount === visibleIds.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;
  const emptyMessage =
    options.length === 0
      ? "当前范围内没有可选值"
      : needle && visibleOptions.length === 0
        ? "没有匹配的选项"
        : null;

  return (
    <>
      <div className="column-filter-search">
        <span className="column-filter-search-icon" aria-hidden="true">
          <Icon name="search" size={14} />
        </span>
        <label className="sr-only" htmlFor={searchId}>
          搜索{label}选项
        </label>
        <input
          id={searchId}
          type="search"
          className="column-filter-search-input"
          placeholder="搜索选项"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button
            className="column-filter-search-clear"
            type="button"
            aria-label={`清除${label}选项搜索`}
            onClick={() => setQuery("")}
          >
            <Icon name="x" size={13} />
          </button>
        ) : null}
      </div>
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
      {showOptions && options.length > 0 ? (
        <div className="filter-option-bulk">
          <label className="filter-option-bulk-all" title={`全选当前显示的${label}选项`}>
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={visibleIds.length === 0}
              ref={(element) => {
                if (element) element.indeterminate = someVisibleSelected;
              }}
              aria-label={`全选当前显示的${label}选项`}
              onChange={(event) =>
                onSelectionChange(
                  applyFilterSelection(
                    selected,
                    visibleIds,
                    event.target.checked ? "select" : "deselect",
                  ),
                )
              }
            />
            <span>全选</span>
          </label>
          <button
            className="btn btn-secondary btn-sm filter-option-bulk-invert"
            type="button"
            disabled={visibleIds.length === 0}
            title={`反选当前显示的 ${visibleIds.length} 项`}
            aria-label={`反选当前显示的${label}选项`}
            onClick={() => onSelectionChange(applyFilterSelection(selected, visibleIds, "invert"))}
          >
            反选
          </button>
        </div>
      ) : null}
      {showLoading ? (
        <div className="column-filter-status" role="status">
          <Icon name="loader" size={13} className="spin" /> 正在加载出现次数…
        </div>
      ) : emptyMessage ? (
        <p className="column-filter-empty">{emptyMessage}</p>
      ) : (
        <div className="filter-option-list">
          {visibleOptions.map((option) => (
            <label className="filter-option" key={option.id} title={option.label}>
              <input
                type="checkbox"
                checked={selectedSet.has(option.id)}
                onChange={() => onToggle(option.id)}
              />
              <span className="filter-option-label">{option.label}</span>
              <span className="filter-option-count">
                {!error && typeof option.count === "number"
                  ? option.count.toLocaleString("zh-CN")
                  : ""}
              </span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}
