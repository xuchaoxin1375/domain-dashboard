import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Icon, type IconName } from "../../lib/icons.js";
import { FilterBottomSheet } from "./FilterBottomSheet.js";

export type ToolbarMoreSheetItem = {
  id: string;
  label: string;
  icon?: IconName;
  description?: string;
  badge?: string | number;
  ariaLabel?: string;
  onSelect: () => void;
};

/**
 * 窄屏工具栏的共享“更多操作”底部弹窗：触发按钮常驻工具栏单行，点开后在原生 <dialog>
 * 弹窗中集中承载次要操作与附加控制；动作与桌面直接按钮同源，关闭/Esc/点外由
 * FilterBottomSheet 恢复触发按钮焦点。
 */
export function ToolbarMoreSheet({
  open,
  onOpenChange,
  items,
  triggerRef,
  triggerLabel = "更多",
  label = "更多操作",
  title = "更多操作",
  summary,
  triggerBadge,
  onBeforeOpen,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly ToolbarMoreSheetItem[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
  triggerLabel?: string;
  label?: string;
  title?: string;
  summary?: string;
  triggerBadge?: string | number;
  onBeforeOpen?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  const sheetId = useId();
  const [mounted, setMounted] = useState(open);
  const openRef = useRef(open);
  openRef.current = open;
  const pendingItemRef = useRef<(() => void) | null>(null);
  const renderSheet = open || mounted;
  const closing = renderSheet && !open;

  useEffect(() => {
    if (open) {
      pendingItemRef.current = null;
      setMounted(true);
    }
  }, [open]);

  useEffect(() => {
    if (mounted || !pendingItemRef.current) return;
    const action = pendingItemRef.current;
    pendingItemRef.current = null;
    action();
  }, [mounted]);

  function handleToggle() {
    if (open) {
      onOpenChange(false);
      return;
    }
    onBeforeOpen?.();
    onOpenChange(true);
  }

  function handleSheetExited() {
    if (openRef.current) return;
    setMounted(false);
  }

  return (
    <div className={`toolbar-more${className ? ` ${className}` : ""}`}>
      <button
        ref={triggerRef}
        className="btn btn-secondary toolbar-more-trigger"
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? sheetId : undefined}
        title={label}
        onClick={handleToggle}
      >
        <Icon name="sliders" size={15} /> {triggerLabel}
        {triggerBadge !== undefined && triggerBadge !== 0 ? (
          <span className="filter-trigger-count" aria-hidden="true">
            {triggerBadge}
          </span>
        ) : null}
      </button>
      {renderSheet ? (
        <FilterBottomSheet
          id={sheetId}
          title={title}
          closeLabel={`关闭${title}`}
          className="toolbar-sheet"
          closing={closing}
          onClose={() => {
            if (!closing) onOpenChange(false);
          }}
          onExited={handleSheetExited}
        >
          {summary ? <p className="toolbar-sheet-summary">{summary}</p> : null}
          {children ? <div className="toolbar-sheet-extra">{children}</div> : null}
          <div className="toolbar-sheet-actions">
            {items.map((item) => (
              <button
                key={item.id}
                className="toolbar-sheet-action"
                type="button"
                aria-label={item.ariaLabel}
                onClick={() => {
                  if (closing) return;
                  pendingItemRef.current = item.onSelect;
                  onOpenChange(false);
                }}
              >
                {item.icon ? (
                  <span className="toolbar-sheet-action-icon" aria-hidden="true">
                    <Icon name={item.icon} size={17} />
                  </span>
                ) : null}
                <span className="toolbar-sheet-action-copy">
                  <span className="toolbar-sheet-action-label">
                    {item.label}
                    {item.badge !== undefined && item.badge !== 0 ? (
                      <span className="filter-trigger-count" aria-hidden="true">
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                  {item.description ? (
                    <span className="toolbar-sheet-action-desc">{item.description}</span>
                  ) : null}
                </span>
                <Icon name="chevronRight" size={16} />
              </button>
            ))}
          </div>
        </FilterBottomSheet>
      ) : null}
    </div>
  );
}
