import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "../lib/icons.js";

type SplitMenuPosition = { top: number; left: number; placement: "top" | "bottom" };

export type SplitButtonMenuItem = {
  id: string;
  label: string;
  description?: string;
  icon?: IconName;
  badge?: string;
  onSelect: () => void;
};

export type SplitButtonProps = {
  label: ReactNode;
  icon?: IconName;
  onPrimary: () => void;
  items: readonly SplitButtonMenuItem[];
  menuLabel: string;
  menuTitle?: string;
  menuPlacement?: "top" | "bottom";
  className?: string;
  buttonClassName?: string;
  primaryTitle?: string;
  disabled?: boolean;
};

export function SplitButton({
  label,
  icon,
  onPrimary,
  items,
  menuLabel,
  menuTitle,
  menuPlacement = "bottom",
  className,
  buttonClassName = "btn-secondary",
  primaryTitle,
  disabled = false,
}: SplitButtonProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<SplitMenuPosition | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusRef = useRef<number | null>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open) {
      setMenuPosition(null);
      return;
    }
    function updateMenuPosition() {
      const toggle = toggleRef.current;
      const menu = menuRef.current;
      if (!toggle || !menu) return;
      const rect = toggle.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = window.innerHeight;
      const menuWidth = menu.offsetWidth || 244;
      const menuHeight = menu.offsetHeight || 0;
      const margin = 8;
      const left = Math.min(
        Math.max(rect.right - menuWidth, margin),
        Math.max(margin, viewportWidth - menuWidth - margin),
      );
      let placement = menuPlacement;
      let top = placement === "top" ? rect.top - 8 - menuHeight : rect.bottom + 6;
      if (placement === "top" && top < margin) {
        placement = "bottom";
        top = rect.bottom + 6;
      } else if (
        placement === "bottom" &&
        top + menuHeight > viewportHeight - margin &&
        rect.top - 8 - menuHeight >= margin
      ) {
        placement = "top";
        top = rect.top - 8 - menuHeight;
      }
      top = Math.min(Math.max(top, margin), Math.max(margin, viewportHeight - menuHeight - margin));
      setMenuPosition((previous) =>
        previous &&
        previous.top === top &&
        previous.left === left &&
        previous.placement === placement
          ? previous
          : { top, left, placement },
      );
    }
    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, menuPlacement]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      toggleRef.current?.focus();
    }
    function handleFocusIn(event: FocusEvent) {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [open]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  useEffect(() => {
    if (!open || pendingFocusRef.current === null) return;
    const index = pendingFocusRef.current;
    pendingFocusRef.current = null;
    itemRefs.current[index]?.focus();
  }, [open]);

  function focusItem(index: number) {
    const count = items.length;
    if (count === 0) return;
    const normalized = ((index % count) + count) % count;
    itemRefs.current[normalized]?.focus();
  }

  function openWithFocus(index: number) {
    pendingFocusRef.current = index;
    setOpen(true);
  }

  function closeMenu() {
    setOpen(false);
  }

  function choose(item: SplitButtonMenuItem) {
    closeMenu();
    item.onSelect();
  }

  function handleToggleClick() {
    if (open) {
      closeMenu();
      return;
    }
    openWithFocus(0);
  }

  function handleToggleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (open) focusItem(0);
      else openWithFocus(0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (open) focusItem(items.length - 1);
      else openWithFocus(items.length - 1);
    }
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const active = document.activeElement;
    const currentIndex = itemRefs.current.indexOf(
      active instanceof HTMLButtonElement ? active : null,
    );
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusItem(currentIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(items.length - 1);
    }
  }

  return (
    <div className={className ? `split-btn ${className}` : "split-btn"} ref={containerRef}>
      <button
        className={`btn ${buttonClassName} split-btn-main`}
        type="button"
        title={primaryTitle}
        disabled={disabled}
        onClick={() => {
          closeMenu();
          onPrimary();
        }}
      >
        {icon ? <Icon name={icon} size={15} /> : null}
        {label}
      </button>
      <button
        ref={toggleRef}
        className={`btn ${buttonClassName} split-btn-toggle`}
        type="button"
        aria-label={menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={menuTitle ?? menuLabel}
        disabled={disabled}
        onClick={handleToggleClick}
        onKeyDown={handleToggleKeyDown}
      >
        <Icon name="chevronDown" size={14} />
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              className={`split-btn-menu glass-panel split-btn-menu-${menuPosition?.placement ?? menuPlacement}`}
              id={menuId}
              role="menu"
              aria-label={menuLabel}
              style={
                menuPosition
                  ? {
                      top: menuPosition.top,
                      left: menuPosition.left,
                      right: "auto",
                      bottom: "auto",
                    }
                  : { top: 0, left: 0, right: "auto", bottom: "auto", visibility: "hidden" }
              }
              onKeyDown={handleMenuKeyDown}
            >
              {items.map((item, index) => (
                <button
                  key={item.id}
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  className="split-btn-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => choose(item)}
                >
                  {item.icon ? <Icon name={item.icon} size={15} /> : null}
                  <span className="split-btn-menu-copy">
                    <span className="split-btn-menu-label">
                      {item.label}
                      {item.badge ? (
                        <span className="split-btn-menu-badge">{item.badge}</span>
                      ) : null}
                    </span>
                    {item.description ? (
                      <span className="split-btn-menu-desc">{item.description}</span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
