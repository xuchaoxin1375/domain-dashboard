export interface FilterOptionRowProps {
  label: string;
  optionId: string;
  optionLabel: string;
  countLabel: string;
  checked: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onToggle: () => void;
  onOnly: () => void;
}

function optionTitle(optionLabel: string, disabledReason?: string) {
  return disabledReason ? `${optionLabel}：${disabledReason}` : optionLabel;
}

/**
 * 列头值清单的复选行：标签与计数在左侧，悬停或键盘 :focus-visible 时在行内
 * 展开“仅看此项”（占用行内空间并推开计数，不覆盖计数或标签）。
 */
export function FilterOptionRow({
  label,
  optionId,
  optionLabel,
  countLabel,
  checked,
  disabled = false,
  disabledReason,
  onToggle,
  onOnly,
}: FilterOptionRowProps) {
  const onlyLabel = `仅看${label}：${optionLabel}`;
  const onlyTitle = disabled ? disabledReason : `仅筛选“${optionLabel}”，清除${label}的其他已选值`;
  const inputId = `filter-option-${label}-${optionId}`;
  const labelBase = disabled ? "filter-option is-disabled" : "filter-option";

  return (
    <div className={`filter-option-row${disabled ? " is-disabled" : ""}`} data-option-id={optionId}>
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
      {disabled && disabledReason ? (
        <span className="sr-only" id={`${inputId}-reason`}>
          {disabledReason}
        </span>
      ) : null}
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
