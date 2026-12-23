import type { ReactNode } from "react";
import type { PopoverWidthConfig } from "../lib/popover-width.js";
import { AnchoredPopover, type PopoverDismissReason } from "./AnchoredPopover.js";

const ACCOUNT_FILTER_RESIZE = {
  storageKey: "domain-dashboard.filter-popover-width:account",
  label: "调整筛选面板宽度",
  defaultWidth: 520,
  minWidth: 360,
  maxWidth: 760,
} satisfies PopoverWidthConfig;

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
      maxWidth={ACCOUNT_FILTER_RESIZE.defaultWidth}
      resize={ACCOUNT_FILTER_RESIZE}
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
