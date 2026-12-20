import { type ReactNode, useRef } from "react";
import { useAnchoredPopover } from "./useAnchoredPopover.js";

type AnchoredTarget = { readonly current: HTMLElement | null };

/** 共享的非模态锚定气泡外壳：.popover-panel + .popover-arrow，定位见 useAnchoredPopover。 */
export function AnchoredPopover({
  anchorRef,
  fallbackAnchorRef,
  maxWidth,
  className,
  label,
  children,
}: {
  anchorRef?: AnchoredTarget;
  fallbackAnchorRef?: AnchoredTarget;
  maxWidth: number;
  className?: string;
  label: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useAnchoredPopover({ panelRef, anchorRef, fallbackAnchorRef, maxWidth });

  return (
    <div
      ref={panelRef}
      className={className ? `popover-panel ${className}` : "popover-panel"}
      role="dialog"
      aria-label={label}
    >
      <span className="popover-arrow" aria-hidden="true" />
      {children}
    </div>
  );
}
