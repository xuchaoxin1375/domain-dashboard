import type { ReactNode } from "react";
import { AnchoredPopover, type PopoverDismissReason } from "./AnchoredPopover.js";

/** 工具栏筛选气泡：固定标题 + 可滚动字段区 + 固定底栏，复用共享气泡外壳。 */
export function FilterPanel({
  title,
  anchorRef,
  onCancel,
  onApply,
  children,
}: {
  title: string;
  anchorRef: { readonly current: HTMLElement | null };
  onCancel: (reason?: PopoverDismissReason) => void;
  onApply: () => void;
  children: ReactNode;
}) {
  return (
    <AnchoredPopover
      className="filter-panel"
      label={title}
      anchorRef={anchorRef}
      maxWidth={520}
      onDismiss={(reason) => onCancel(reason)}
    >
      <div className="panel-title">{title}</div>
      <div className="filter-body popover-body">
        <div className="filter-grid">{children}</div>
      </div>
      <div className="panel-actions">
        <button className="btn btn-ghost" type="button" onClick={() => onCancel()}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={onApply}>
          应用筛选
        </button>
      </div>
    </AnchoredPopover>
  );
}
