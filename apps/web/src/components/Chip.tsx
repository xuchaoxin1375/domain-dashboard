import { Icon } from "../lib/icons.js";

/** 工具栏下方生效筛选摘要 chip：移除按钮独立可聚焦并带可访问名。 */
export function Chip({
  label,
  value,
  title,
  onRemove,
}: {
  label: string;
  value: string;
  title?: string;
  onRemove: () => void;
}) {
  return (
    <span className="chip" title={title ?? `${label}：${value}`}>
      {label}：{value}
      <button type="button" aria-label={`移除筛选 ${label}`} onClick={onRemove}>
        <Icon name="x" size={11} />
      </button>
    </span>
  );
}
