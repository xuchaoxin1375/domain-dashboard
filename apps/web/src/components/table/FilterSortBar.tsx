import { Icon } from "../../lib/icons.js";

export function FilterSortBar({
  fieldLabel,
  sortOrder,
  onSortChange,
}: {
  fieldLabel: string;
  sortOrder: "asc" | "desc" | null;
  onSortChange: (order: "asc" | "desc") => void;
}) {
  return (
    <fieldset className="filter-sort-bar" aria-label={`${fieldLabel}表格排序`}>
      <button
        className={`filter-sort-btn${sortOrder === "asc" ? " is-active" : ""}`}
        type="button"
        aria-pressed={sortOrder === "asc"}
        aria-label={`按${fieldLabel}升序排序`}
        title={`按${fieldLabel}升序排序并回到第 1 页`}
        onClick={() => onSortChange("asc")}
      >
        <Icon name="sortAsc" size={14} /> 升序
      </button>
      <button
        className={`filter-sort-btn${sortOrder === "desc" ? " is-active" : ""}`}
        type="button"
        aria-pressed={sortOrder === "desc"}
        aria-label={`按${fieldLabel}降序排序`}
        title={`按${fieldLabel}降序排序并回到第 1 页`}
        onClick={() => onSortChange("desc")}
      >
        <Icon name="sortDesc" size={14} /> 降序
      </button>
    </fieldset>
  );
}
