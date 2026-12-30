import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef } from "react";
import { Icon, type IconName } from "../../lib/icons.js";
import { describeSelectionScopeEffects, remainingSelectionCount } from "../../lib/selection.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";

export interface SelectionScopeMenuProps {
  selectedCount: number;
  filteredCount: number;
  selectedInFilter: number;
  selectedOutside: number;
  allFilteredSelected: boolean;
  pageCount: number;
  selectedOnPage: number;
  filteredLoading?: boolean;
  filteredLoadingReason?: string;
  busy?: boolean;
  busyReason?: string;
  summaryText?: string;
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
  description?: string;
  icon: IconName;
  onSelect: () => void;
  disabledReason?: string;
}

/** 各表工具栏的“选择范围”共享入口按钮。 */
export function SelectionScopeTrigger({
  open,
  controlsId,
  onClick,
  buttonRef,
  className = "btn btn-secondary btn-sm",
  iconSize = 14,
}: {
  open: boolean;
  controlsId?: string;
  onClick: () => void;
  buttonRef?: { readonly current: HTMLButtonElement | null };
  className?: string;
  iconSize?: number;
}) {
  return (
    <button
      ref={buttonRef}
      className={`${className} selection-scope-trigger`}
      type="button"
      aria-label="选择范围"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? controlsId : undefined}
      title="选择本页或当前筛选结果的动作范围"
      onClick={onClick}
    >
      <Icon name="checkSquare" size={iconSize} /> <span>选择范围</span>
    </button>
  );
}

/**
 * 共享“选择范围”锚定菜单：显式区分本页与当前筛选结果（跨页）动作。
 * 未选中条目时也可主动打开，用于全选/取消当前筛选结果、反选本页/当前筛选结果与仅选当前筛选结果。
 */
export function SelectionScopeMenu({
  id,
  open,
  anchorRef,
  onOpenChange,
  ...props
}: SelectionScopeMenuProps & {
  id?: string;
  open: boolean;
  anchorRef: { readonly current: HTMLElement | null };
  onOpenChange: (open: boolean) => void;
}) {
  const generatedId = useId();
  if (!open) return null;
  return (
    <SelectionScopePanel
      id={id ?? generatedId}
      anchorRef={anchorRef}
      onOpenChange={onOpenChange}
      {...props}
    />
  );
}

function SelectionScopePanel({
  id,
  anchorRef,
  onOpenChange,
  selectedCount,
  filteredCount,
  selectedInFilter,
  selectedOutside,
  allFilteredSelected,
  pageCount,
  selectedOnPage,
  filteredLoading = false,
  filteredLoadingReason = "正在读取当前筛选结果…",
  busy = false,
  busyReason,
  summaryText,
  pageEmptyReason = "当前页没有可选择的条目",
  filteredEmptyReason = "当前筛选没有可选择的条目",
  onToggleFiltered,
  onInvertPage,
  onInvertFiltered,
  onSelectOnlyFiltered,
}: SelectionScopeMenuProps & {
  id: string;
  anchorRef: { readonly current: HTMLElement | null };
  onOpenChange: (open: boolean) => void;
}) {
  const actionsRef = useRef<HTMLDivElement>(null);
  const disabledByBusy = busy || filteredLoading;
  const busyDisabledReason = filteredLoading
    ? filteredLoadingReason
    : (busyReason ?? "正在处理，请稍候");
  const filteredDisabledReason = filteredCount === 0 ? filteredEmptyReason : undefined;
  const effectTexts = describeSelectionScopeEffects({
    filteredCount,
    selectedInFilter,
    allFilteredSelected,
    pageCount,
    selectedOnPage,
    selectedOutside,
  });
  const remainingFiltered = remainingSelectionCount(filteredCount, selectedInFilter);

  const actions: ScopeMenuAction[] = [
    {
      id: "toggle-filtered",
      label: allFilteredSelected
        ? `取消当前筛选已选（${filteredCount}）`
        : `全选当前筛选结果（${filteredCount}）`,
      description: effectTexts.toggleFiltered,
      icon: allFilteredSelected ? "checkSquare" : "square",
      onSelect: onToggleFiltered,
      disabledReason: disabledByBusy ? busyDisabledReason : (filteredDisabledReason ?? undefined),
    },
    {
      id: "invert-page",
      label: `反选本页（${pageCount}）`,
      description: effectTexts.invertPage,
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
      description: effectTexts.invertFiltered,
      icon: "swap",
      onSelect: onInvertFiltered,
      disabledReason: disabledByBusy ? busyDisabledReason : (filteredDisabledReason ?? undefined),
    },
    {
      id: "invert-all",
      label: `全部反选（${remainingFiltered}）`,
      description: effectTexts.invertAll,
      icon: "swap",
      onSelect: onInvertFiltered,
      disabledReason: disabledByBusy ? busyDisabledReason : (filteredDisabledReason ?? undefined),
    },
    ...(selectedOutside > 0
      ? [
          {
            id: "select-only-filtered",
            label: `仅选当前筛选结果（${filteredCount}）`,
            description: effectTexts.selectOnlyFiltered,
            icon: "check" as const,
            onSelect: onSelectOnlyFiltered,
            disabledReason: disabledByBusy
              ? busyDisabledReason
              : (filteredDisabledReason ?? undefined),
          },
        ]
      : []),
  ];

  useEffect(() => {
    const items = Array.from(
      actionsRef.current?.querySelectorAll<HTMLButtonElement>(".selection-scope-item") ?? [],
    );
    const enabled = items.find((item) => item.getAttribute("aria-disabled") !== "true");
    (enabled ?? items[0])?.focus({ preventScroll: true });
  }, []);

  function moveFocus(key: string) {
    const items = Array.from(
      actionsRef.current?.querySelectorAll<HTMLButtonElement>(".selection-scope-item") ?? [],
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number;
    if (key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    } else if (key === "ArrowUp") {
      nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
    } else if (key === "Home") {
      nextIndex = 0;
    } else {
      nextIndex = items.length - 1;
    }
    items[nextIndex]?.focus({ preventScroll: true });
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (
      event.key !== "ArrowDown" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    event.preventDefault();
    moveFocus(event.key);
  }

  function dismiss(reason: PopoverDismissReason) {
    onOpenChange(false);
    if (reason === "escape") anchorRef.current?.focus({ preventScroll: true });
  }

  function choose(action: ScopeMenuAction) {
    if (action.disabledReason) return;
    const anchor = anchorRef.current;
    onOpenChange(false);
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    action.onSelect();
  }

  return (
    <AnchoredPopover
      id={id}
      anchorRef={anchorRef}
      maxWidth={320}
      className="selection-scope-panel"
      label="选择范围"
      role="menu"
      portal
      onDismiss={dismiss}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node) {
          if (event.currentTarget.contains(next) || anchorRef.current?.contains(next)) return;
        }
        onOpenChange(false);
      }}
    >
      <div className="selection-scope-content">
        <div className="row-context-menu-header selection-scope-head">
          <Icon name="checkSquare" size={13} />
          <span className="selection-scope-summary">
            {summaryText ??
              `已选 ${selectedCount} · 当前筛选内 ${selectedInFilter} · 筛选外 ${selectedOutside}`}
          </span>
        </div>
        <div className="selection-scope-actions" ref={actionsRef}>
          {actions.map((action) => (
            <button
              key={action.id}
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
                {action.disabledReason || action.description ? (
                  <span className="selection-scope-desc">
                    {action.disabledReason ?? action.description}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      </div>
    </AnchoredPopover>
  );
}
