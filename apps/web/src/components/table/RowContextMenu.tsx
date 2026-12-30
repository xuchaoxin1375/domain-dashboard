import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { positionContextMenu } from "../../lib/context-menu.js";
import { Icon, type IconName } from "../../lib/icons.js";

export interface RowContextMenuItem {
  kind: "item";
  id: string;
  label: string;
  icon: IconName;
  onSelect?: () => void;
  /** 原生外链菜单项；启用时渲染为锚点，保留新标签/复制链接语义。 */
  href?: string;
  external?: boolean;
  disabled?: boolean;
  disabledReason?: string;
}

export interface RowContextMenuSeparator {
  kind: "separator";
  id: string;
}

export type RowContextMenuEntry = RowContextMenuItem | RowContextMenuSeparator;

function enabledRowMenuItems(menu: ParentNode): HTMLElement[] {
  return Array.from(
    menu.querySelectorAll<HTMLElement>(
      ".row-context-menu-item:not(:disabled):not([aria-disabled='true'])",
    ),
  );
}

/** Row context menu keyboard navigation (Arrow/Home/End/Space on links/Tab/Escape). */
function handleRowMenuKeyDown(
  event: ReactKeyboardEvent<HTMLElement>,
  menu: HTMLElement,
  onClose: (restoreFocus: boolean) => void,
) {
  const enabled = enabledRowMenuItems(menu);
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
  const currentIndex = enabled.indexOf(document.activeElement as HTMLElement);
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

/** Shared menu action rows, used by the right-click menu and the anchored side bubble. */
export function RowMenuActionItems({
  items,
  onActivate,
  itemClassName,
}: {
  items: RowContextMenuEntry[];
  onActivate: (item: RowContextMenuItem) => void;
  itemClassName?: string;
}) {
  const className = itemClassName
    ? `row-context-menu-item ${itemClassName}`
    : "row-context-menu-item";
  return (
    <>
      {items.map((entry) => {
        if (entry.kind === "separator") {
          return <hr key={entry.id} className="row-context-menu-sep" />;
        }
        const content: ReactNode = (
          <>
            <span className="row-context-menu-icon" aria-hidden="true">
              <Icon name={entry.icon} size={15} />
            </span>
            <span className="row-context-menu-label">{entry.label}</span>
            {entry.disabled && entry.disabledReason ? (
              <span className="row-context-menu-hint">{entry.disabledReason}</span>
            ) : null}
          </>
        );
        if (entry.href && !entry.disabled) {
          return (
            <a
              key={entry.id}
              className={className}
              role="menuitem"
              href={entry.href}
              target={entry.external ? "_blank" : undefined}
              rel={entry.external ? "noopener noreferrer" : undefined}
              onClick={() => onActivate(entry)}
            >
              {content}
            </a>
          );
        }
        return (
          <button
            key={entry.id}
            className={className}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            aria-disabled={entry.disabled || undefined}
            title={entry.disabled ? entry.disabledReason : undefined}
            onClick={() => {
              if (!entry.disabled) onActivate(entry);
            }}
          >
            {content}
          </button>
        );
      })}
    </>
  );
}

/** Row context menu header and item rows. */
function RowMenuItemContent({
  targetLabel,
  items,
  onActivate,
}: {
  targetLabel: string;
  items: RowContextMenuEntry[];
  onActivate: (item: RowContextMenuItem) => void;
}) {
  return (
    <>
      <div className="row-context-menu-header">
        <Icon name="globe" size={13} />
        <span className="row-context-menu-target" title={targetLabel}>
          {targetLabel}
        </span>
      </div>
      <RowMenuActionItems items={items} onActivate={onActivate} />
    </>
  );
}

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
      const first = enabledRowMenuItems(menu)[0];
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

  function selectItem(item: RowContextMenuItem) {
    if (item.disabled) return;
    onClose(true);
    item.onSelect?.();
  }

  return createPortal(
    <div
      ref={menuRef}
      className="row-context-menu glass-panel"
      role="menu"
      aria-label={ariaLabel}
      tabIndex={-1}
      style={{
        left: position?.left ?? x,
        top: position?.top ?? y,
        visibility: position ? "visible" : "hidden",
      }}
      onKeyDown={(event) => {
        const menu = menuRef.current;
        if (!menu) return;
        handleRowMenuKeyDown(event, menu, onClose);
      }}
    >
      <RowMenuItemContent targetLabel={targetLabel} items={items} onActivate={selectItem} />
    </div>,
    document.body,
  );
}
