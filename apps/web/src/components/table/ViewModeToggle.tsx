import { Icon, type IconName } from "../../lib/icons.js";
import type { ListViewMode } from "../../lib/view-mode.js";

const OPTIONS: ReadonlyArray<{
  value: ListViewMode;
  label: string;
  title: string;
  icon: IconName;
}> = [
  {
    value: "table",
    label: "表格视图",
    title: "以表格列展示，便于横向对比、排序与列头筛选",
    icon: "table",
  },
  {
    value: "card",
    label: "卡片视图",
    title: "以卡片展示，窄屏阅读与逐条操作更方便；桌面宽屏自动多列",
    icon: "layoutGrid",
  },
];

export function ViewModeToggle({
  value,
  onChange,
  label = "列表视图",
  className,
}: {
  value: ListViewMode;
  onChange: (mode: ListViewMode) => void;
  label?: string;
  className?: string;
}) {
  return (
    <fieldset className={`view-switch${className ? ` ${className}` : ""}`} aria-label={label}>
      <legend className="sr-only">{label}</legend>
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          className="view-switch-btn"
          type="button"
          aria-pressed={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          <Icon name={option.icon} size={14} />
          <span>{option.label}</span>
        </button>
      ))}
    </fieldset>
  );
}
