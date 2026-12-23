import { useId } from "react";
import { AnchoredPopover, type PopoverDismissReason } from "./AnchoredPopover.js";
import { type ColumnFilterOption, FilterOptionList } from "./table/FilterOptionList.js";

export interface DomainFilterGroup {
  key: string;
  label: string;
  options: readonly ColumnFilterOption[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  onSelectionChange: (ids: readonly string[]) => void;
  onClear: () => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

/** 窄屏卡片视图的域名筛选入口：分组列出 5 个列筛选，复用与列头相同的值清单与即时生效语义。 */
export function DomainFilterPanel({
  anchorRef,
  groups,
  onClose,
  onClearAll,
}: {
  anchorRef: { readonly current: HTMLElement | null };
  groups: readonly DomainFilterGroup[];
  onClose: (reason?: PopoverDismissReason) => void;
  onClearAll: () => void;
}) {
  const baseId = useId();
  const selectedCount = groups.reduce((total, group) => total + group.selected.length, 0);

  return (
    <AnchoredPopover
      className="filter-panel domain-filter-panel"
      label="筛选域名"
      anchorRef={anchorRef}
      maxWidth={520}
      onDismiss={(reason) => onClose(reason)}
    >
      <div className="panel-title">筛选域名</div>
      <div className="popover-body domain-filter-groups">
        {groups.map((group) => {
          const headingId = `${baseId}-${group.key}`;
          return (
            <section className="domain-filter-group" key={group.key} aria-labelledby={headingId}>
              <div className="domain-filter-group-head">
                <h3 id={headingId}>{group.label}</h3>
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  disabled={group.selected.length === 0}
                  onClick={group.onClear}
                >
                  清空
                </button>
              </div>
              <FilterOptionList
                label={group.label}
                options={group.options}
                selected={group.selected}
                onToggle={group.onToggle}
                onSelectionChange={group.onSelectionChange}
                loading={group.loading}
                error={group.error}
                onRetry={group.onRetry}
              />
            </section>
          );
        })}
      </div>
      <div className="panel-actions domain-filter-actions">
        <span className="column-filter-selected">
          {selectedCount > 0 ? `已选 ${selectedCount} 项` : "未选择值"}
        </span>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={selectedCount === 0}
          onClick={onClearAll}
        >
          清空全部
        </button>
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => onClose()}>
          完成
        </button>
      </div>
    </AnchoredPopover>
  );
}
