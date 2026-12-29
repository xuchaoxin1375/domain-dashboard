import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "../../lib/icons.js";

export interface SelectionScopeMenuProps {
  selectedCount: number;
  filteredCount: number;
  selectedInFilter: number;
  selectedOutside: number;
  allFilteredSelected: boolean;
  pageCount: number;
  filteredLoading?: boolean;
  busy?: boolean;
  busyReason?: string;
  pageEmptyReason?: string;
  filteredEmptyReason?: string;
  onToggleFiltered: () => void;
  onInvertPage: () => void;
  onInvertFiltered: () => void;
  onSelectOnlyFiltered: () => void;
}

interface ScopeMenuAction {
  id: string;
  label: string;
  icon: IconName;
  onSelect: () => void;
  disabledReason?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** 批量条共享“选择范围”菜单：显式区分本页与当前筛选结果（跨页）动作。 */
export function SelectionScopeMenu({
  selectedCount,
  filteredCount,
  selectedInFilter,
  selectedOutside,
  allFilteredSelected,
  pageCount,
  filteredLoading = false,
  busy = false,
  busyReason,
  pageEmptyReason = "当前页没有可选择的条目",
  filteredEmptyReason = "当前筛选没有可选择的条目",
  onToggleFiltered,
  onInvertPage,
  onInvertFiltered,
  onSelectOnlyFiltered,
}: SelectionScopeMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();
  const disabledByBusy = busy || filteredLoading;
  const busyDisabledReason = filteredLoading
    ? "正在读取当前筛选结果…"
    : (busyReason ?? "正在处理，请稍候");
  const filteredDisabledReason = filteredCount === 0 ? filteredEmptyReason : undefined;

  const actions: ScopeMenuAction[] = [
    {
      id: "toggle-filtered",
      label: allFilteredSelected
        ? `取消当前筛选已选（${filteredCount}）`
        : `全选当前筛选结果（${filteredCount}）`,
      icon: allFilteredSelected ? "checkSquare" : "square",
      onSelect: onToggleFiltered,
      disabledReason: disabledByBusy ? busyDisabledReason : (filteredDisabledReason ?? undefined),
    },
    {
      id: "invert-page",
      label: `反选本页（${pageCount}）`,
      icon: "swap",
      onSelect: onInvertPage,
      disabledReason: disabledByBusy
        ? busyDisabledReason
        : pageCount === 0
          ? pageEmptyReason
          : undefined,
    },
    {
      id: "invert-filtered",
      label: `反选当前筛选结果（${filteredCount}）`,
      icon: "swap",
      onSelect: onInvertFiltered,
      disabledReason: disabledByBusy ? busyDisabledReason : (filteredDisabledReason ?? undefined),
    },
    ...(selectedOutside > 0
      ? [
          {
            id: "select-only-filtered",
            label: `仅选当前筛选结果（${filteredCount}）`,
            icon: "check" as const,
            onSelect: onSelectOnlyFiltered,
            disabledReason: disabledByBusy
              ? busyDisabledReason
              : (filteredDisabledReason ?? undefined),
          },
        ]
      : []),
  ];

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      closeMenu(true);
    }
    function handleFocusIn(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu(false);
    }
    function handleViewportChange() {
      closeMenu(false);
    }
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [open, closeMenu]);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const bulkBar = trigger.closest(".bulk-bar");
    const anchorRect =
      bulkBar instanceof HTMLElement ? bulkBar.getBoundingClientRect() : triggerRect;
    const anchorTop = Math.min(triggerRect.top, anchorRect.top);
    const anchorBottom = Math.max(triggerRect.bottom, anchorRect.bottom);
    const margin = 12;
    const gap = 8;
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = window.innerHeight;
    const left = clamp(
      triggerRect.left + triggerRect.width / 2 - menuRect.width / 2,
      margin,
      viewportWidth - menuRect.width - margin,
    );
    let top = anchorTop - gap - menuRect.height;
    if (top < margin) top = anchorBottom + gap;
    top = clamp(top, margin, viewportHeight - menuRect.height - margin);
    setPosition({ left: Math.round(left), top: Math.round(top) });
  }, [open]);

  useEffect(() => {
    if (!open || !position) return;
    const menu = menuRef.current;
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>(".selection-scope-item"));
    const target =
      items.find((item) => item.getAttribute("aria-disabled") !== "true") ?? items[0] ?? menu;
    target.focus({ preventScroll: true });
  }, [open, position]);

  function focusItem(index: number) {
    if (actions.length === 0) return;
    const normalized = ((index % actions.length) + actions.length) % actions.length;
    itemRefs.current[normalized]?.focus({ preventScroll: true });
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
      focusItem(currentIndex < 0 ? actions.length - 1 : currentIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(actions.length - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    }
  }

  function choose(action: ScopeMenuAction) {
    if (action.disabledReason) return;
    closeMenu(true);
    action.onSelect();
    window.setTimeout(() => {
      if (triggerRef.current?.isConnected) {
        triggerRef.current.focus({ preventScroll: true });
        return;
      }
      const fallback = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".table-card .table-scroll[tabindex], .table-card .data-cards button, .table-card .data-cards input, .table-card button",
        ),
      ).find((element) => element.getClientRects().length > 0 && !element.matches(":disabled"));
      fallback?.focus({ preventScroll: true });
    }, 0);
  }

  return (
    <>
      <button
        ref={triggerRef}
        className="btn btn-secondary btn-sm selection-scope-trigger"
        type="button"
        aria-label="选择范围"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="选择本页或当前筛选结果的动作范围"
        onClick={() => {
          if (open) closeMenu(false);
          else {
            setPosition(null);
            setOpen(true);
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          if (open && position) {
            focusItem(event.key === "ArrowDown" ? 0 : actions.length - 1);
          } else {
            setPosition(null);
            setOpen(true);
          }
        }}
      >
        <Icon name="checkSquare" size={12} /> 选择范围 <Icon name="chevronDown" size={12} />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              className="row-context-menu selection-scope-menu"
              role="menu"
              aria-label="选择范围"
              tabIndex={-1}
              style={{
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                visibility: position ? "visible" : "hidden",
              }}
              onKeyDown={handleMenuKeyDown}
            >
              <div className="row-context-menu-header selection-scope-head">
                <Icon name="checkSquare" size={13} />
                <span className="selection-scope-summary">
                  已选 {selectedCount} · 当前筛选内 {selectedInFilter} · 筛选外 {selectedOutside}
                </span>
              </div>
              {actions.map((action, index) => (
                <button
                  key={action.id}
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  className="row-context-menu-item selection-scope-item"
                  type="button"
                  role="menuitem"
                  aria-disabled={action.disabledReason ? "true" : undefined}
                  onClick={() => choose(action)}
                >
                  <span className="row-context-menu-icon" aria-hidden="true">
                    <Icon name={action.icon} size={15} />
                  </span>
                  <span className="selection-scope-copy">
                    <span className="selection-scope-label">{action.label}</span>
                    {action.disabledReason ? (
                      <span className="selection-scope-desc">{action.disabledReason}</span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
