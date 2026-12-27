import type { DomainSort, SortOrder } from "@domain-dashboard/shared";
import type { CardDisplayMode } from "../../lib/card-display-mode.js";
import { CardListOptions, type CardSortOption } from "./CardListOptions.js";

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

const CARD_SORT_OPTIONS: readonly CardSortOption[] = DOMAIN_CARD_SORT_OPTIONS.map(
  ([value, label]) => ({ value, label }),
);

/** 域名卡片视图的列表头等价能力（排序、显示模式），统一放在“更多操作”弹窗内。 */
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
  return (
    <CardListOptions
      sortValue={`${sort}:${order}`}
      sortOptions={CARD_SORT_OPTIONS}
      onSortChange={(value) => {
        const [nextSort, nextOrder] = value.split(":");
        if (!nextSort || !nextOrder) return;
        onSortChange(nextSort as DomainSort, nextOrder as SortOrder);
      }}
      cardDisplayMode={cardDisplayMode}
      onCardDisplayModeChange={onCardDisplayModeChange}
    />
  );
}
