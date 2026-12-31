import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type ColumnFilterOption,
  filterOptionCountsAvailable,
  filterOptionIdsByCount,
  filterVisibleFilterOptions,
  type OptionSortState,
  selectableFilterOptions,
  sortFilterOptions,
} from "../../lib/filter-option-utils.js";
import { applyFilterSelection } from "../../lib/filter-selection.js";
import { Icon } from "../../lib/icons.js";
import { FilterHelpPopover } from "./FilterHelpPopover.js";
import { FilterOptionBulkBar } from "./FilterOptionBulkBar.js";
import { FilterOptionRow } from "./FilterOptionRow.js";
import { FilterSortBar } from "./FilterSortBar.js";

export type { ColumnFilterOption } from "../../lib/filter-option-utils.js";

export interface FilterOptionListProps {
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  notice?: ReactNode;
  narrow?: boolean;
  active?: boolean;
  sortable?: boolean;
  sortOrder?: "asc" | "desc" | null;
  onSortChange?: (order: "asc" | "desc") => void;
  helpOpen?: boolean;
  onToggleHelp?: () => void;
  onCloseHelp?: () => void;
  helpButtonRef?: RefObject<HTMLButtonElement | null>;
}

function cssEscape(value: string): string {
  if (typeof window !== "undefined" && window.CSS?.escape) return window.CSS.escape(value);
  return value.replace(/["\\]/g, "\\$&");
}

/**
 * 列头/窄屏筛选共用的值清单：可选表格排序条、搜索+原序/名称/计数排序、
 * 全选/反选/重复项/唯一项/说明、唯一滚动复选值清单与桌面悬停/窄屏左滑“仅看此项”。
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
  narrow = false,
  active = true,
  sortable = false,
  sortOrder = null,
  onSortChange,
  helpOpen = false,
  onToggleHelp,
  onCloseHelp,
  helpButtonRef,
}: FilterOptionListProps) {
  const [query, setQuery] = useState("");
  const [optionSort, setOptionSort] = useState<OptionSortState | null>(null);
  const [swipedRowId, setSwipedRowId] = useState<string | null>(null);
  const [snapCloseId, setSnapCloseId] = useState<string | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listBodyRef = useRef<HTMLDivElement>(null);

  const showLoading = loading && !error;
  const hasError = Boolean(error);
  const countsAvailable = !loading && !hasError && filterOptionCountsAvailable(options);
  const filteredOptions = filterVisibleFilterOptions(options, query);
  const visibleOptions = sortFilterOptions(filteredOptions, optionSort);
  const selectableVisible = selectableFilterOptions(visibleOptions);
  const selectableVisibleIds = selectableVisible.map((option) => option.id);
  const selectedSet = new Set(selected);
  const emptyMessage =
    options.length === 0
      ? "当前范围内没有可选值"
      : query.trim() && filteredOptions.length === 0
        ? "没有匹配的选项"
        : null;

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (narrow) return;
    setSwipedRowId(null);
    setSnapCloseId(null);
  }, [narrow]);

  useEffect(() => {
    if (!active) return;
    setSwipedRowId(null);
    setSnapCloseId(null);
    if (listBodyRef.current) listBodyRef.current.scrollTop = 0;
  }, [active]);

  function clearSnapClose() {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    setSnapCloseId((current) => (current === null ? current : null));
  }

  function markSnapClose(optionId: string) {
    if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
    setSnapCloseId(optionId);
    snapTimerRef.current = window.setTimeout(() => {
      snapTimerRef.current = null;
      setSnapCloseId((current) => (current === optionId ? null : current));
    }, 170);
  }

  function resetScroll() {
    if (listBodyRef.current) listBodyRef.current.scrollTop = 0;
  }

  function updateQuery(next: string) {
    setQuery(next);
    setSwipedRowId(null);
    clearSnapClose();
    resetScroll();
  }

  function handleOptionSort(target: "name" | "count") {
    if (target === "count" && !countsAvailable) return;
    setOptionSort((current) => {
      if (current?.field === target) {
        return { field: target, dir: current.dir === "asc" ? "desc" : "asc" };
      }
      return { field: target, dir: target === "count" ? "desc" : "asc" };
    });
    setSwipedRowId(null);
    resetScroll();
  }

  function handleOriginalOrder() {
    setOptionSort(null);
    setSwipedRowId(null);
    resetScroll();
  }

  function handleSelectAll(checked: boolean) {
    setSwipedRowId(null);
    onSelectionChange(
      applyFilterSelection(selected, selectableVisibleIds, checked ? "select" : "deselect"),
    );
  }

  function handleInvert() {
    setSwipedRowId(null);
    onSelectionChange(applyFilterSelection(selected, selectableVisibleIds, "invert"));
  }

  function handleCountSelection(mode: "duplicates" | "uniques") {
    const ids = filterOptionIdsByCount(visibleOptions, mode);
    if (ids.length === 0) return;
    setSwipedRowId(null);
    onSelectionChange(ids);
  }

  function focusOptionCheckbox(optionId: string) {
    const row = listBodyRef.current?.querySelector<HTMLElement>(
      `[data-option-id="${cssEscape(optionId)}"]`,
    );
    const input = row?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    input?.focus({ preventScroll: true });
  }

  function handleOnlyOption(optionId: string) {
    onSelectionChange([optionId]);
    if (narrow) {
      setSwipedRowId(null);
      window.requestAnimationFrame(() => focusOptionCheckbox(optionId));
    }
  }

  function handleRowDragStart(optionId: string) {
    if (swipedRowId && swipedRowId !== optionId) markSnapClose(swipedRowId);
    setSwipedRowId(null);
    if (snapCloseId && snapCloseId !== optionId) clearSnapClose();
  }

  function handleRowSettle(optionId: string, nextOpen: boolean) {
    if (nextOpen) {
      clearSnapClose();
      setSwipedRowId(optionId);
    } else {
      setSwipedRowId((current) => (current === optionId ? null : current));
      markSnapClose(optionId);
    }
  }

  function handleRowFocus(optionId: string) {
    clearSnapClose();
    setSwipedRowId(optionId);
  }

  function handleListClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const nameActive = optionSort?.field === "name";
  const countActive = optionSort?.field === "count";

  return (
    <>
      {sortable && onSortChange ? (
        <FilterSortBar fieldLabel={label} sortOrder={sortOrder} onSortChange={onSortChange} />
      ) : null}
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
            title="清除搜索"
            onClick={() => {
              updateQuery("");
              window.requestAnimationFrame(() => inputRef.current?.focus());
            }}
          >
            <Icon name="x" size={13} />
          </button>
        ) : null}
        <fieldset className="filter-option-sort" aria-label="选项排序">
          <button
            className={`filter-option-sort-btn${optionSort === null ? " is-active" : ""}`}
            type="button"
            aria-pressed={optionSort === null}
            title="保留字段默认顺序"
            onClick={handleOriginalOrder}
          >
            原序
          </button>
          <button
            className={`filter-option-sort-btn${nameActive ? " is-active" : ""}`}
            type="button"
            aria-pressed={nameActive}
            title={`按名称排序${
              nameActive
                ? optionSort?.dir === "desc"
                  ? "（当前降序，再次点击反转为升序）"
                  : "（当前升序，再次点击反转为降序）"
                : ""
            }`}
            onClick={() => handleOptionSort("name")}
          >
            名称
            <Icon
              name={nameActive && optionSort?.dir === "desc" ? "chevronDown" : "chevronUp"}
              size={10}
            />
          </button>
          <button
            className={`filter-option-sort-btn${countActive ? " is-active" : ""}`}
            type="button"
            disabled={!countsAvailable}
            aria-pressed={countActive}
            title={
              !countsAvailable
                ? "计数不可用，无法按计数排序"
                : `按出现次数排序${
                    countActive
                      ? optionSort?.dir === "asc"
                        ? "（当前升序，再次点击反转为降序）"
                        : "（当前降序，再次点击反转为升序）"
                      : ""
                  }`
            }
            onClick={() => handleOptionSort("count")}
          >
            计数
            <Icon
              name={countActive && optionSort?.dir === "asc" ? "chevronUp" : "chevronDown"}
              size={10}
            />
          </button>
        </fieldset>
      </div>
      <FilterOptionBulkBar
        label={label}
        visibleOptions={visibleOptions}
        selected={selected}
        loading={loading}
        error={hasError}
        countsAvailable={countsAvailable}
        helpOpen={helpOpen}
        helpButtonRef={helpButtonRef}
        helpContent={
          <FilterHelpPopover
            portal={!narrow}
            anchorRef={helpButtonRef}
            onClose={() => onCloseHelp?.()}
          />
        }
        onSelectAll={handleSelectAll}
        onInvert={handleInvert}
        onDuplicates={() => handleCountSelection("duplicates")}
        onUniques={() => handleCountSelection("uniques")}
        onToggleHelp={() => onToggleHelp?.()}
      />
      {notice ? (
        <div className="filter-layer-note" role="note">
          <Icon name="info" size={14} />
          <span>{notice}</span>
        </div>
      ) : null}
      {narrow ? (
        <div className="filter-swipe-hint" aria-hidden="true">
          <Icon name="arrowLeft" size={12} /> 向左滑动条目显示「仅看此项」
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
      <div
        className="popover-body filter-option-body"
        ref={listBodyRef}
        onClickCapture={handleListClickCapture}
      >
        {showLoading ? (
          <div className="column-filter-status filter-option-state" role="status">
            <Icon name="loader" size={13} className="spin" /> 正在加载出现次数…
          </div>
        ) : emptyMessage ? (
          <p className="column-filter-empty filter-option-state">{emptyMessage}</p>
        ) : (
          <fieldset className="filter-option-list" aria-label={`${label}选项`}>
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
                narrow={narrow}
                swiped={narrow && swipedRowId === option.id}
                snapClose={narrow && snapCloseId === option.id}
                suppressClickRef={suppressClickRef}
                onToggle={() => onToggle(option.id)}
                onOnly={() => handleOnlyOption(option.id)}
                onSwipeStart={() => handleRowDragStart(option.id)}
                onSwipeSettle={(open) => handleRowSettle(option.id, open)}
                onSwipeFocus={() => handleRowFocus(option.id)}
              />
            ))}
          </fieldset>
        )}
      </div>
    </>
  );
}
