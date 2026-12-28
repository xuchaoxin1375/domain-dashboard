import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { AnchoredPopover } from "../AnchoredPopover.js";
import {
  type RowContextMenuEntry,
  type RowContextMenuItem,
  RowMenuActionItems,
} from "./RowContextMenu.js";

export const ROW_ACTION_BUBBLE_WIDTH = 248;

const ACTION_SELECTOR = ".row-action-bubble-action:not(:disabled):not([aria-disabled='true'])";

export function enabledRowActionBubbleItems(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(ACTION_SELECTOR));
}

export function focusRowActionBubbleAction(which: "first" | "last" = "first") {
  const actions = enabledRowActionBubbleItems(document);
  const target = which === "last" ? actions[actions.length - 1] : actions[0];
  target?.focus({ preventScroll: true });
}

/**
 * Right-side hover/action bubble for a domain row or card. The white rounded
 * popover reuses the shared context-menu action rows and item classes, while
 * the shell positions it beside the domain trigger with a side arrow.
 */
export function RowActionBubble({
  id,
  anchorRef,
  targetLabel,
  hint,
  items,
  focusOnMount = false,
  onSelectItem,
  onClose,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
}: {
  id?: string;
  anchorRef: { readonly current: HTMLElement | null };
  targetLabel: string;
  hint: string;
  items: RowContextMenuEntry[];
  focusOnMount?: boolean;
  onSelectItem: (item: RowContextMenuItem) => void;
  onClose: (restoreFocus: boolean) => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const hintId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusOnMount) return;
    const first = enabledRowActionBubbleItems(actionsRef.current ?? document)[0];
    first?.focus({ preventScroll: true });
  }, [focusOnMount]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      onClose(true);
      return;
    }
    if (event.key === " " && document.activeElement instanceof HTMLAnchorElement) {
      event.preventDefault();
      document.activeElement.click();
      return;
    }
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const enabled = enabledRowActionBubbleItems(actionsRef.current ?? document);
    if (enabled.length === 0) return;
    event.preventDefault();
    const currentIndex = enabled.indexOf(document.activeElement as HTMLElement);
    let nextIndex: number;
    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = enabled.length - 1;
    } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % enabled.length;
    } else {
      nextIndex = currentIndex <= 0 ? enabled.length - 1 : currentIndex - 1;
    }
    enabled[nextIndex]?.focus({ preventScroll: true });
  }

  return createPortal(
    <AnchoredPopover
      id={id}
      anchorRef={anchorRef}
      maxWidth={ROW_ACTION_BUBBLE_WIDTH}
      className="row-action-bubble"
      label={`${targetLabel} 操作`}
      role="menu"
      sidePlacement="right"
      onDismiss={(reason) => onClose(reason === "escape")}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        onBlur?.();
      }}
      onKeyDown={handleKeyDown}
      ariaDescribedBy={hintId}
    >
      <div className="row-action-bubble-content">
        <div className="row-action-bubble-hint" id={hintId}>
          {hint}
        </div>
        <div className="row-action-bubble-actions" ref={actionsRef}>
          <RowMenuActionItems
            items={items}
            onActivate={onSelectItem}
            itemClassName="row-action-bubble-action"
          />
        </div>
      </div>
    </AnchoredPopover>,
    document.body,
  );
}
