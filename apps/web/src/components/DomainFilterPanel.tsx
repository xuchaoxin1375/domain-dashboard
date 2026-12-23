import { type KeyboardEvent, useId, useState } from "react";
import { Icon } from "../lib/icons.js";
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

/**
 * 窄屏卡片视图的域名筛选入口：顶部字段页签替代重复标题，一次只展示当前字段的固定操作区与滚动值清单，
 * 与列头筛选共用相同的搜索、全选/反选、计数和即时生效语义。
 */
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
  const [activeKey, setActiveKey] = useState(groups[0]?.key ?? "");
  const activeGroup = groups.find((group) => group.key === activeKey) ?? groups[0];
  const selectedCount = groups.reduce((total, group) => total + group.selected.length, 0);

  function tabId(key: string) {
    return `${baseId}-tab-${key}`;
  }

  function panelId(key: string) {
    return `${baseId}-panel-${key}`;
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % groups.length;
    else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + groups.length) % groups.length;
    } else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = groups.length - 1;
    if (nextIndex === null) return;
    const nextGroup = groups[nextIndex];
    if (!nextGroup) return;
    event.preventDefault();
    setActiveKey(nextGroup.key);
    window.requestAnimationFrame(() => {
      document.getElementById(tabId(nextGroup.key))?.focus();
    });
  }

  if (!activeGroup) return null;

  return (
    <AnchoredPopover
      className="filter-panel domain-filter-panel"
      label="筛选域名"
      anchorRef={anchorRef}
      maxWidth={520}
      onDismiss={(reason) => onClose(reason)}
    >
      <div className="import-tabs domain-filter-tabs" role="tablist" aria-label="筛选字段">
        {groups.map((group, index) => (
          <button
            key={group.key}
            id={tabId(group.key)}
            className="import-tab"
            type="button"
            role="tab"
            aria-selected={activeGroup.key === group.key}
            aria-controls={panelId(group.key)}
            tabIndex={activeGroup.key === group.key ? 0 : -1}
            onClick={() => setActiveKey(group.key)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
          >
            {group.label}
            {group.selected.length > 0 ? (
              <span className="import-tab-count">{group.selected.length}</span>
            ) : null}
          </button>
        ))}
      </div>
      {groups.map((group) => (
        <div
          key={group.key}
          className="domain-filter-tabpanel"
          id={panelId(group.key)}
          role="tabpanel"
          aria-labelledby={tabId(group.key)}
          hidden={activeGroup.key !== group.key}
        >
          <FilterOptionList
            label={group.label}
            options={group.options}
            selected={group.selected}
            onToggle={group.onToggle}
            onSelectionChange={group.onSelectionChange}
            onClear={group.onClear}
            loading={group.loading}
            error={group.error}
            onRetry={group.onRetry}
          />
        </div>
      ))}
      <div className="panel-actions domain-filter-actions">
        <span className="column-filter-selected" aria-live="polite">
          {selectedCount > 0 ? `已选 ${selectedCount} 项` : "未选择值"}
        </span>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={selectedCount === 0}
          onClick={onClearAll}
        >
          <Icon name="trash" size={13} /> 清空全部
        </button>
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => onClose()}>
          <Icon name="check" size={13} /> 完成
        </button>
      </div>
    </AnchoredPopover>
  );
}
