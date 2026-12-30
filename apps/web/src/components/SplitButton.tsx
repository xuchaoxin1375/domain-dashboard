import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "../lib/icons.js";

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
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusRef = useRef<number | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      toggleRef.current?.focus();
    }
    function handleFocusIn(event: FocusEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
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
      {open ? (
        <div
          className={`split-btn-menu glass-panel split-btn-menu-${menuPlacement}`}
          id={menuId}
          role="menu"
          aria-label={menuLabel}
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
                  {item.badge ? <span className="split-btn-menu-badge">{item.badge}</span> : null}
                </span>
                {item.description ? (
                  <span className="split-btn-menu-desc">{item.description}</span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
