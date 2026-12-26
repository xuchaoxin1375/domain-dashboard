import type { DomainSort, SortOrder } from "@domain-dashboard/shared";
import { useId } from "react";
import type { CardDisplayMode } from "../../lib/card-display-mode.js";
import { CardDisplayModeToggle } from "./CardDisplayModeToggle.js";

export const DOMAIN_CARD_SORT_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["name:asc", "域名 A→Z"],
  ["name:desc", "域名 Z→A"],
  ["expiresAt:asc", "到期最近"],
  ["expiresAt:desc", "到期最远"],
  ["status:asc", "状态"],
  ["provider:asc", "注册商"],
  ["updatedAt:desc", "最后同步（最近优先）"],
  ["updatedAt:asc", "最后同步（最久优先）"],
];

/** 卡片视图顶部的列表头能力（排序、显示模式），统一放在“更多操作”弹窗内。 */
export function DomainCardListOptions({
  sort,
  order,
  onSortChange,
  cardDisplayMode,
  onCardDisplayModeChange,
}: {
  sort: DomainSort;
  order: SortOrder;
  onSortChange: (sort: DomainSort, order: SortOrder) => void;
  cardDisplayMode: CardDisplayMode;
  onCardDisplayModeChange: (mode: CardDisplayMode) => void;
}) {
  const sortSelectId = useId();

  return (
    <>
      <div className="toolbar-sheet-section">
        <label className="toolbar-sheet-section-label" htmlFor={sortSelectId}>
          排序
        </label>
        <select
          id={sortSelectId}
          className="select toolbar-sheet-select"
          aria-label="排序"
          value={`${sort}:${order}`}
          onChange={(event) => {
            const [nextSort, nextOrder] = event.target.value.split(":");
            if (!nextSort || !nextOrder) return;
            onSortChange(nextSort as DomainSort, nextOrder as SortOrder);
          }}
        >
          {DOMAIN_CARD_SORT_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="toolbar-sheet-section">
        <span className="toolbar-sheet-section-label">卡片显示</span>
        <CardDisplayModeToggle
          value={cardDisplayMode}
          onChange={onCardDisplayModeChange}
          className="toolbar-sheet-view-switch"
        />
      </div>
    </>
  );
}
