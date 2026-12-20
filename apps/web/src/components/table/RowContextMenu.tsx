import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { positionContextMenu } from "../../lib/context-menu.js";
import { Icon, type IconName } from "../../lib/icons.js";

export interface RowContextMenuItem {
  kind: "item";
  id: string;
  label: string;
  icon: IconName;
  onSelect: () => void;
  disabled?: boolean;
  disabledReason?: string;
}

export interface RowContextMenuSeparator {
  kind: "separator";
  id: string;
}

export type RowContextMenuEntry = RowContextMenuItem | RowContextMenuSeparator;

export function RowContextMenu({
  x,
  y,
  targetLabel,
  ariaLabel,
  items,
  focusMode,
  onClose,
}: {
  x: number;
  y: number;
  targetLabel: string;
  ariaLabel: string;
  items: RowContextMenuEntry[];
  focusMode: "pointer" | "keyboard";
  onClose: (restoreFocus: boolean) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    setPosition(
      positionContextMenu({
        x,
        y,
        width: rect.width,
        height: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }),
    );
  }, [x, y]);

  useLayoutEffect(() => {
    if (!position) return;
    const menu = menuRef.current;
    if (!menu) return;
    if (focusMode === "keyboard") {
      const first = enabledItems(menu)[0];
      if (first) first.focus({ preventScroll: true });
      else menu.focus({ preventScroll: true });
    } else {
      menu.focus({ preventScroll: true });
    }
  }, [position, focusMode]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node) || menuRef.current?.contains(event.target)) return;
      onCloseRef.current(false);
    }
    function handleScroll() {
      onCloseRef.current(false);
    }
    function handleResize() {
      onCloseRef.current(false);
    }
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const menu = menuRef.current;
    if (!menu) return;
    const enabled = enabledItems(menu);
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
    if (
      event.key !== "ArrowDown" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    if (enabled.length === 0) return;
    event.preventDefault();
    const currentIndex = enabled.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number;
    if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % enabled.length;
    } else if (event.key === "ArrowUp") {
      nextIndex = currentIndex <= 0 ? enabled.length - 1 : currentIndex - 1;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else {
      nextIndex = enabled.length - 1;
    }
    enabled[nextIndex]?.focus({ preventScroll: true });
  }

  function selectItem(item: RowContextMenuItem) {
    if (item.disabled) return;
    onClose(true);
    item.onSelect();
  }

  return createPortal(
    <div
      ref={menuRef}
      className="row-context-menu"
      role="menu"
      aria-label={ariaLabel}
      tabIndex={-1}
      style={{
        left: position?.left ?? x,
        top: position?.top ?? y,
        visibility: position ? "visible" : "hidden",
      }}
      onKeyDown={handleMenuKeyDown}
    >
      <div className="row-context-menu-header">
        <Icon name="globe" size={13} />
        <span className="row-context-menu-target" title={targetLabel}>
          {targetLabel}
        </span>
      </div>
      {items.map((entry) =>
        entry.kind === "separator" ? (
          <hr key={entry.id} className="row-context-menu-sep" />
        ) : (
          <button
            key={entry.id}
            className="row-context-menu-item"
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            aria-disabled={entry.disabled || undefined}
            title={entry.disabled ? entry.disabledReason : undefined}
            onClick={() => selectItem(entry)}
          >
            <span className="row-context-menu-icon" aria-hidden="true">
              <Icon name={entry.icon} size={15} />
            </span>
            <span className="row-context-menu-label">{entry.label}</span>
            {entry.disabled && entry.disabledReason ? (
              <span className="row-context-menu-hint">{entry.disabledReason}</span>
            ) : null}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

function enabledItems(menu: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    menu.querySelectorAll<HTMLButtonElement>(".row-context-menu-item:not(:disabled)"),
  );
}
