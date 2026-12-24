import { useSwipeRevealRow } from "./useSwipeRevealRow.js";

export interface FilterOptionRowProps {
  label: string;
  optionId: string;
  optionLabel: string;
  countLabel: string;
  checked: boolean;
  disabled?: boolean;
  disabledReason?: string;
  narrow?: boolean;
  swiped?: boolean;
  snapClose?: boolean;
  suppressClickRef: { current: boolean };
  onToggle: () => void;
  onOnly: () => void;
  onSwipeStart?: () => void;
  onSwipeSettle?: (open: boolean) => void;
  onSwipeFocus?: () => void;
}

function optionTitle(optionLabel: string, disabledReason?: string) {
  return disabledReason ? `${optionLabel}：${disabledReason}` : optionLabel;
}

/**
 * 列头值清单的复选行：桌面端悬停/键盘聚焦在行内展开“仅看此项”并推开计数；
 * 窄屏使用左右裁剪结构左滑露出同一操作，并保留 Tab 聚焦自动展开的可访问入口。
 */
export function FilterOptionRow({
  label,
  optionId,
  optionLabel,
  countLabel,
  checked,
  disabled = false,
  disabledReason,
  narrow = false,
  swiped = false,
  snapClose = false,
  suppressClickRef,
  onToggle,
  onOnly,
  onSwipeStart,
  onSwipeSettle,
  onSwipeFocus,
}: FilterOptionRowProps) {
  const onlyLabel = `仅看${label}：${optionLabel}`;
  const onlyTitle = disabled ? disabledReason : `仅筛选“${optionLabel}”，清除${label}的其他已选值`;
  const inputId = `filter-option-${label}-${optionId}`;
  const labelBase = disabled ? "filter-option is-disabled" : "filter-option";
  const swipe = useSwipeRevealRow({
    enabled: narrow && !disabled,
    open: swiped,
    suppressClickRef,
    onDragStart: onSwipeStart ?? noop,
    onSettle: onSwipeSettle ?? noop,
  });

  const labelNode = (
    <label className={labelBase} title={optionTitle(optionLabel, disabledReason)}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={optionLabel}
        aria-describedby={disabled && disabledReason ? `${inputId}-reason` : undefined}
        onChange={onToggle}
      />
      <span className="filter-option-label">{optionLabel}</span>
      <span className="filter-option-count">{countLabel}</span>
    </label>
  );
  const disabledReasonNode =
    disabled && disabledReason ? (
      <span className="sr-only" id={`${inputId}-reason`}>
        {disabledReason}
      </span>
    ) : null;

  if (!narrow) {
    return (
      <div
        className={`filter-option-row${disabled ? " is-disabled" : ""}`}
        data-option-id={optionId}
      >
        {labelNode}
        {disabledReasonNode}
        <button
          className="filter-option-only"
          type="button"
          disabled={disabled}
          aria-label={onlyLabel}
          title={onlyTitle}
          onClick={onOnly}
        >
          仅看此项
        </button>
      </div>
    );
  }

  const rowClassName = [
    "filter-option-row",
    "is-swipe",
    disabled ? "is-disabled" : "",
    swiped && !swipe.swiping ? "is-swiped" : "",
    swipe.swiping ? "is-swiping" : "",
    snapClose && !swipe.swiping ? "is-snap-close" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={swipe.rowRef}
      className={rowClassName}
      data-option-id={optionId}
      style={swipe.rowStyle}
      onPointerDown={swipe.onPointerDown}
    >
      <div className="filter-option-content">
        {labelNode}
        {disabledReasonNode}
      </div>
      {!disabled ? (
        <div className="filter-option-swipe-clip">
          <button
            className="filter-option-swipe-action"
            type="button"
            tabIndex={0}
            aria-label={onlyLabel}
            title={onlyTitle}
            onFocus={onSwipeFocus}
            onClick={onOnly}
          >
            <span className="filter-option-swipe-label" style={swipe.actionLabelStyle}>
              仅看此项
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function noop() {}
