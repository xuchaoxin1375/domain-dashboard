import { Icon } from "../../lib/icons.js";

/**
 * 域名筛选气泡共享底栏：左侧清除筛选（左下角）与已选摘要，右侧导出计数与完成。
 * 清除只移除筛选条件，不关闭面板；导出打开页面既有导出范围弹层并预选当前筛选。
 */
export function FilterPopoverFooter({
  className,
  clearDisabled,
  onClear,
  summary,
  exportCount,
  onExport,
  onDone,
}: {
  className: string;
  clearDisabled: boolean;
  onClear: () => void;
  summary: string;
  exportCount: number;
  onExport: () => void;
  onDone: () => void;
}) {
  const exportDisabled = exportCount <= 0;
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
          <Icon name="trash" size={13} /> 清除筛选
        </button>
        <span className="column-filter-selected sr-only" aria-live="polite">
          {summary}
        </span>
      </div>
      <div className="filter-footer-trailing">
        <button
          className="btn btn-secondary btn-sm filter-export-button"
          type="button"
          disabled={exportDisabled}
          title={
            exportDisabled
              ? "当前筛选结果没有可导出的域名"
              : `导出当前筛选结果的全部 ${exportCount.toLocaleString("zh-CN")} 个域名`
          }
          onClick={onExport}
        >
          <Icon name="fileDown" size={13} /> 导出 {exportCount.toLocaleString("zh-CN")}
        </button>
        <button
          className="btn btn-primary btn-sm filter-done-button"
          type="button"
          onClick={onDone}
        >
          <Icon name="check" size={13} /> 完成
        </button>
      </div>
    </div>
  );
}
