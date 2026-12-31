import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons.js";

type ExportMenuPosition = { top: number; left: number; width: number };

export function FilterExportMenu({
  resultCount,
  entityNoun,
  countsDisabled,
  countsTitle,
  resultsDisabled,
  resultsTitle,
  onExportCounts,
  onExportResults,
  portal = false,
  anchorRef,
}: {
  resultCount: number;
  entityNoun: string;
  countsDisabled: boolean;
  countsTitle: string;
  resultsDisabled: boolean;
  resultsTitle: string;
  onExportCounts?: () => void;
  onExportResults?: () => void;
  portal?: boolean;
  anchorRef?: RefObject<HTMLElement | null>;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<ExportMenuPosition | null>(null);

  useLayoutEffect(() => {
    if (!portal) return;
    function updatePosition() {
      const anchor = anchorRef?.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;
      const rect = anchor.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(268, viewportWidth - 16);
      const menuHeight = menu.offsetHeight || 0;
      const margin = 8;
      const left = Math.min(
        Math.max(rect.left, margin),
        Math.max(margin, viewportWidth - width - margin),
      );
      let top = rect.top - 8 - menuHeight;
      if (top < margin) top = rect.bottom + 8;
      top = Math.min(Math.max(top, margin), Math.max(margin, viewportHeight - menuHeight - margin));
      setPosition((previous) =>
        previous && previous.top === top && previous.left === left && previous.width === width
          ? previous
          : { top, left, width },
      );
    }
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [portal, anchorRef]);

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

  const menu = (
    <div
      ref={menuRef}
      className="filter-export-menu glass-panel"
      role="menu"
      aria-label="导出选项"
      style={
        portal
          ? position
            ? {
                position: "fixed",
                top: position.top,
                left: position.left,
                right: "auto",
                bottom: "auto",
                width: position.width,
                maxWidth: "none",
                zIndex: 100,
              }
            : {
                position: "fixed",
                top: 0,
                left: 0,
                right: "auto",
                bottom: "auto",
                visibility: "hidden",
                zIndex: 100,
              }
          : undefined
      }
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
  return portal && typeof document !== "undefined" ? createPortal(menu, document.body) : menu;
}
