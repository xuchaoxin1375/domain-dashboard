import { type KeyboardEvent, useEffect, useRef } from "react";
import { Icon } from "../../lib/icons.js";

export function FilterExportMenu({
  resultCount,
  entityNoun,
  countsDisabled,
  countsTitle,
  resultsDisabled,
  resultsTitle,
  onExportCounts,
  onExportResults,
}: {
  resultCount: number;
  entityNoun: string;
  countsDisabled: boolean;
  countsTitle: string;
  resultsDisabled: boolean;
  resultsTitle: string;
  onExportCounts?: () => void;
  onExportResults?: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = menuRef.current?.querySelector<HTMLButtonElement>(
      ".filter-export-item:not(:disabled)",
    );
    first?.focus({ preventScroll: true });
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(".filter-export-item:not(:disabled)"),
    );
    if (items.length === 0) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = Math.max(currentIndex, 0);
    if (event.key === "ArrowDown") nextIndex = (nextIndex + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = (nextIndex - 1 + items.length) % items.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    items[nextIndex]?.focus({ preventScroll: true });
  }

  if (!onExportCounts && !onExportResults) return null;

  return (
    <div
      ref={menuRef}
      className="filter-export-menu"
      role="menu"
      aria-label="导出选项"
      onKeyDown={handleKeyDown}
    >
      <div className="filter-export-heading">导出选项</div>
      {onExportCounts ? (
        <button
          className="filter-export-item"
          role="menuitem"
          type="button"
          disabled={countsDisabled}
          title={countsTitle}
          onClick={onExportCounts}
        >
          <span className="filter-export-icon" aria-hidden="true">
            <Icon name="listCount" size={15} />
          </span>
          <span className="filter-export-text">
            <strong>导出计数</strong>
            <small>当前字段各值出现次数（原序）</small>
          </span>
          <span className="filter-export-badge">CSV</span>
        </button>
      ) : null}
      {onExportResults ? (
        <button
          className="filter-export-item"
          role="menuitem"
          type="button"
          disabled={resultsDisabled}
          title={resultsTitle}
          onClick={onExportResults}
        >
          <span className="filter-export-icon" aria-hidden="true">
            <Icon name="fileDown" size={15} />
          </span>
          <span className="filter-export-text">
            <strong>导出筛选结果</strong>
            <small>
              按当前筛选导出全部 {resultCount.toLocaleString("zh-CN")} 个{entityNoun}
            </small>
          </span>
          <span className="filter-export-badge">{resultCount.toLocaleString("zh-CN")}</span>
        </button>
      ) : null}
    </div>
  );
}
