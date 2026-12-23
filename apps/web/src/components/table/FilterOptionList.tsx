import { useId, useState } from "react";
import { Icon } from "../../lib/icons.js";

export interface ColumnFilterOption {
  id: string;
  label: string;
  count?: number;
}

/** 列头/窄屏筛选共用的值清单：可选搜索、加载/错误状态、复选值清单与出现次数。 */
export function FilterOptionList({
  label,
  options,
  selected,
  onToggle,
  loading = false,
  error = null,
  onRetry,
  searchableThreshold = 6,
}: {
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  searchableThreshold?: number;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const selectedSet = new Set(selected);
  // 只读加载态不渲染回退/全量选项；数据就绪后再一次性给出最终清单，避免选项数量、
  // 搜索框和加载行在勾选刷新时来回插入/移除造成布局跳动。错误态仍保留可勾选的回退清单。
  const showLoading = loading && !error;
  const showOptions = !showLoading;
  const searchable = showOptions && (options.length > searchableThreshold || query.length > 0);
  const needle = query.trim().toLowerCase();
  const visibleOptions = needle
    ? options.filter(
        (option) =>
          option.label.toLowerCase().includes(needle) || option.id.toLowerCase().includes(needle),
      )
    : options;
  const emptyMessage =
    options.length === 0
      ? "当前范围内没有可选值"
      : needle && visibleOptions.length === 0
        ? "没有匹配的选项"
        : null;

  return (
    <>
      {searchable ? (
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
