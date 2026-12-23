import { useId, useRef, useState } from "react";
import { applyFilterSelection } from "../../lib/filter-selection.js";
import { Icon } from "../../lib/icons.js";

export interface ColumnFilterOption {
  id: string;
  label: string;
  count?: number;
}

/**
 * 列头/窄屏筛选共用的值清单：固定图标化操作栏（全选/反选/清空）与搜索框、唯一滚动的复选值清单。
 * 全选/反选只作用于当前搜索可见选项；单行悬停或键盘聚焦时提供“仅看此项”快捷筛选。
 */
export function FilterOptionList({
  label,
  options,
  selected,
  onToggle,
  onSelectionChange,
  onClear,
  loading = false,
  error = null,
  onRetry,
}: {
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  onClear: () => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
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

  function updateQuery(next: string) {
    setQuery(next);
    // 搜索词变化时回到列表顶部，避免停留在旧结果的滚动位置看不到前几条匹配项。
    if (listBodyRef.current) listBodyRef.current.scrollTop = 0;
  }

  return (
    <>
      <fieldset className="filter-option-actions" aria-label={`${label}快捷操作`}>
        <label
          className={`filter-option-action filter-option-action-all${showLoading || visibleIds.length === 0 ? " is-disabled" : ""}`}
          title={
            showLoading
              ? `正在加载${label}选项`
              : `全选当前显示的${label}选项（${visibleOptions.length} 项）`
          }
        >
          <input
            type="checkbox"
            checked={allVisibleSelected}
            disabled={showLoading || visibleIds.length === 0}
            ref={(element) => {
              if (element) element.indeterminate = someVisibleSelected;
            }}
            aria-label={
              showLoading
                ? `正在加载${label}选项`
                : `全选当前显示的${label}选项，共 ${visibleOptions.length} 项`
            }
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
          <span>全选({showLoading ? "…" : visibleOptions.length})</span>
        </label>
        <button
          className="filter-option-action"
          type="button"
          disabled={showLoading || visibleIds.length === 0}
          title={showLoading ? "正在加载选项" : `反选当前显示的 ${visibleIds.length} 项`}
          onClick={() => onSelectionChange(applyFilterSelection(selected, visibleIds, "invert"))}
        >
          <Icon name="swap" size={14} /> 反选
        </button>
        <button
          className="filter-option-action filter-option-action-clear"
          type="button"
          disabled={showLoading || selected.length === 0}
          title={`清空${label}筛选`}
          onClick={onClear}
        >
          <Icon name="trash" size={14} /> 清空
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
              <div className="filter-option-row" key={option.id}>
                <label className="filter-option" title={option.label}>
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
                <button
                  className="filter-option-only"
                  type="button"
                  aria-label={`仅看${label}：${option.label}`}
                  title={`仅筛选“${option.label}”，清除${label}的其他已选值`}
                  onClick={() => onSelectionChange([option.id])}
                >
                  仅看此项
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
