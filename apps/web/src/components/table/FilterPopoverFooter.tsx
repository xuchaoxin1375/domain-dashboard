import type { ReactNode, RefObject } from "react";
import { Icon } from "../../lib/icons.js";

/**
 * 列头值筛/窄屏抽屉共享底栏：左侧清除筛选与导出菜单按钮，右侧完成。
 * 导出菜单内容与真实导出动作由宿主/面板传入；清除只移除当前范围筛选，不关闭面板。
 */
export function FilterPopoverFooter({
  className,
  clearDisabled,
  onClear,
  summary,
  exportCount = 0,
  hasExport = false,
  exportDisabled = true,
  exportTitle = "当前筛选结果没有可导出的条目",
  exportOpen = false,
  onExportToggle,
  exportButtonRef,
  exportMenu,
  onDone,
  doneLabel = "完成",
}: {
  className: string;
  clearDisabled: boolean;
  onClear: () => void;
  summary: string;
  exportCount?: number;
  hasExport?: boolean;
  exportDisabled?: boolean;
  exportTitle?: string;
  exportOpen?: boolean;
  onExportToggle?: () => void;
  exportButtonRef?: RefObject<HTMLButtonElement | null>;
  exportMenu?: ReactNode;
  onDone: () => void;
  doneLabel?: string;
}) {
  return (
    <div className={`panel-actions filter-popover-footer ${className}`}>
      <div className="filter-footer-leading">
        <button
          className="btn btn-ghost btn-sm filter-clear-button"
          type="button"
          disabled={clearDisabled}
          title="清除筛选条件（保持面板打开）"
          onClick={onClear}
        >
          <Icon name="filterX" size={13} /> 清除筛选
        </button>
        {hasExport ? (
          <button
            ref={exportButtonRef}
            className="btn btn-secondary btn-sm filter-export-button"
            type="button"
            aria-haspopup="menu"
            aria-expanded={exportOpen}
            disabled={exportDisabled}
            title={exportTitle}
            data-filter-action="export-toggle"
            onClick={onExportToggle}
          >
            <Icon name="fileDown" size={13} /> 导出 {exportCount.toLocaleString("zh-CN")}
            <Icon name="chevronDown" size={11} className="filter-export-chevron" />
          </button>
        ) : null}
        <span className="column-filter-selected sr-only" aria-live="polite">
          {summary}
        </span>
      </div>
      <div className="filter-footer-trailing">
        <button
          className="btn btn-primary btn-sm filter-done-button"
          type="button"
          onClick={onDone}
        >
          <Icon name="check" size={13} /> {doneLabel}
        </button>
      </div>
      {exportOpen && exportMenu ? exportMenu : null}
    </div>
  );
}
