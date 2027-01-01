import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { shouldOverflowBulkActions } from "../../lib/bulk-mode.js";
import { Icon, type IconName } from "../../lib/icons.js";
import { useMediaQuery } from "../../lib/use-media.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";

export const BULK_MENU_NARROW_QUERY = "(max-width: 800px)";
export const BULK_ACTION_MENU_WIDTH = 360;

export interface BulkActionMenuItem {
  id: string;
  label: string;
  icon?: IconName;
  description?: string;
  disabled?: boolean;
  disabledReason?: string | null;
  onSelect: () => void;
}

function isActionDisabled(item: BulkActionMenuItem): boolean {
  return Boolean(item.disabled || item.disabledReason);
}

/** 窄屏动作菜单：把“选择范围…”固定在首项，其余批量动作保持宿主原顺序。 */
export function buildBulkMenuActions(
  actions: readonly BulkActionMenuItem[],
  onOpenSelectionScope: ((anchor: HTMLButtonElement) => void) | undefined,
  getAnchor: () => HTMLButtonElement | null,
): readonly BulkActionMenuItem[] {
  if (!onOpenSelectionScope) return actions;
  return [
    {
      id: "selection-scope",
      label: "选择范围…",
      icon: "checkSquare",
      description: "可全选或反选当前筛选结果、反选本页",
      onSelect: () => {
        const anchor = getAnchor();
        if (anchor) onOpenSelectionScope(anchor);
      },
    },
    ...actions,
  ];
}

/** 主数据表工具栏/更多操作中的常驻“批量操作”入口；零选中也可点击进入引导态。 */
export function BulkActionTrigger({
  controlsId,
  expanded,
  onClick,
  buttonRef,
  className = "btn btn-secondary btn-sm",
  iconSize = 15,
}: {
  controlsId?: string;
  expanded: boolean;
  onClick: () => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
  iconSize?: number;
}) {
  return (
    <button
      ref={buttonRef}
      className={`${className} bulk-action-trigger`}
      type="button"
      aria-label="批量操作"
      aria-controls={expanded ? controlsId : undefined}
      aria-expanded={expanded}
      title="进入批量操作并查看可用的批量动作"
      onClick={onClick}
    >
      <Icon name="sliders" size={iconSize} /> <span>批量操作</span>
    </button>
  );
}

/** 窄屏批量浮条的“操作”触发按钮；桌面端不渲染。 */
export function BulkActionMenuTrigger({
  open,
  controlsId,
  onClick,
  buttonRef,
  label,
  text = "操作",
}: {
  open: boolean;
  controlsId?: string;
  onClick: () => void;
  buttonRef?: { readonly current: HTMLButtonElement | null };
  label: string;
  text?: string;
}) {
  return (
    <button
      ref={buttonRef}
      className="btn btn-secondary bulk-menu-trigger"
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? controlsId : undefined}
      title={label}
      onClick={onClick}
    >
      <Icon name="sliders" size={15} /> {text}
    </button>
  );
}

/**
 * 窄屏批量动作锚定菜单：复用共享 AnchoredPopover 与选择范围菜单行模板，
 * 优先在浮条上方展开；禁用项保留可聚焦并以 aria-disabled 与可见原因说明。
 */
export function BulkActionMenu({
  id,
  open,
  anchorRef,
  onOpenChange,
  label,
  summaryText,
  actions,
}: {
  id?: string;
  open: boolean;
  anchorRef: { readonly current: HTMLElement | null };
  onOpenChange: (open: boolean) => void;
  label: string;
  summaryText: string;
  actions: readonly BulkActionMenuItem[];
}) {
  const generatedId = useId();
  if (!open) return null;
  return (
    <BulkActionMenuPanel
      id={id ?? generatedId}
      anchorRef={anchorRef}
      onOpenChange={onOpenChange}
      label={label}
      summaryText={summaryText}
      actions={actions}
    />
  );
}

function BulkActionMenuPanel({
  id,
  anchorRef,
  onOpenChange,
  label,
  summaryText,
  actions,
}: {
  id: string;
  anchorRef: { readonly current: HTMLElement | null };
  onOpenChange: (open: boolean) => void;
  label: string;
  summaryText: string;
  actions: readonly BulkActionMenuItem[];
}) {
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const items = Array.from(
      actionsRef.current?.querySelectorAll<HTMLButtonElement>(".bulk-action-menu-item") ?? [],
    );
    const enabled = items.find((item) => item.getAttribute("aria-disabled") !== "true");
    (enabled ?? items[0])?.focus({ preventScroll: true });
  }, []);

  function moveFocus(key: string) {
    const items = Array.from(
      actionsRef.current?.querySelectorAll<HTMLButtonElement>(".bulk-action-menu-item") ?? [],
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

  function choose(action: BulkActionMenuItem) {
    if (isActionDisabled(action)) return;
    const anchor = anchorRef.current;
    onOpenChange(false);
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    action.onSelect();
  }

  return (
    <AnchoredPopover
      id={id}
      anchorRef={anchorRef}
      maxWidth={BULK_ACTION_MENU_WIDTH}
      className="selection-scope-panel bulk-action-menu"
      label={label}
      role="menu"
      portal
      preferAbove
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
          <Icon name="sliders" size={13} />
          <span className="selection-scope-summary">{summaryText}</span>
        </div>
        <div className="selection-scope-actions" ref={actionsRef}>
          {actions.map((item) => {
            const disabled = isActionDisabled(item);
            const detail = disabled ? (item.disabledReason ?? item.description) : item.description;
            return (
              <button
                key={item.id}
                className="row-context-menu-item selection-scope-item bulk-action-menu-item"
                type="button"
                role="menuitem"
                aria-disabled={disabled ? "true" : undefined}
                onClick={() => choose(item)}
              >
                {item.icon ? (
                  <span className="row-context-menu-icon" aria-hidden="true">
                    <Icon name={item.icon} size={15} />
                  </span>
                ) : null}
                <span className="selection-scope-copy">
                  <span className="selection-scope-label">{item.label}</span>
                  {detail ? <span className="selection-scope-desc">{detail}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </AnchoredPopover>
  );
}

/**
 * 四条主表共享的批量操作浮条：桌面端输出原 `.bulk-actions` 插槽；
 * 窄屏（≤800px）默认只保留摘要与“操作”按钮，按需展开上方锚定动作菜单。
 */
export function BulkActionBar({
  id,
  dockRef,
  ariaLabel,
  countText,
  subParts = [],
  srText,
  desktopActions,
  actions,
  narrow,
  guideMode = false,
  guideSubText,
  guideActions,
  guideDesktopActions,
  onCollapse,
  selectionScope,
  onOpenSelectionScope,
}: {
  id?: string;
  dockRef?: RefObject<HTMLElement | null>;
  ariaLabel: string;
  countText: string;
  subParts?: readonly string[];
  srText?: string;
  desktopActions: ReactNode;
  actions: readonly BulkActionMenuItem[];
  /** 显式指定窄屏紧凑呈现；省略时按 800px 媒体查询判断。 */
  narrow?: boolean;
  /** 零选中引导态：显示选择引导与“收起”，动作由宿主按原顺序传入禁用版本。 */
  guideMode?: boolean;
  guideSubText?: string;
  guideActions?: readonly BulkActionMenuItem[];
  guideDesktopActions?: ReactNode;
  onCollapse?: () => void;
  /** 桌面批量浮条内、摘要之后的“选择范围”触发节点。 */
  selectionScope?: ReactNode;
  /** 窄屏“操作”菜单首项“选择范围…”的二级菜单入口，传入“操作”按钮作为锚点。 */
  onOpenSelectionScope?: (anchor: HTMLButtonElement) => void;
}) {
  const mediaNarrow = useMediaQuery(BULK_MENU_NARROW_QUERY);
  const isNarrow = narrow ?? mediaNarrow;
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const internalBarRef = useRef<HTMLElement>(null);
  const barRef = dockRef ?? internalBarRef;
  const summaryRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const actionsMeasureRef = useRef<HTMLDivElement>(null);
  const [overflowActions, setOverflowActions] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const desktopMenuId = useId();
  const desktopMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const isGuide = guideMode;
  const effectiveSubParts = isGuide ? (guideSubText ? [guideSubText] : []) : subParts;
  const effectiveActions = isGuide ? (guideActions ?? actions) : actions;
  const effectiveDesktopActions = isGuide
    ? (guideDesktopActions ?? desktopActions)
    : desktopActions;
  const effectiveSrText = isGuide
    ? `${countText}${guideSubText ? ` · ${guideSubText}` : ""}`
    : srText;
  const summaryText = [countText, ...effectiveSubParts].join(" · ");
  const menuActions = buildBulkMenuActions(
    effectiveActions,
    onOpenSelectionScope,
    () => triggerRef.current,
  );
  const collapseLabel = "收起批量操作浮条";
  const collapseButton =
    isGuide && onCollapse ? (
      <button
        ref={collapseRef}
        className={
          isNarrow
            ? "btn btn-secondary bulk-collapse-trigger"
            : "btn btn-secondary btn-sm bulk-collapse-trigger"
        }
        type="button"
        aria-label={collapseLabel}
        title={collapseLabel}
        onClick={onCollapse}
      >
        <Icon name="x" size={12} /> 收起
      </button>
    ) : null;

  const measureOverflow = useCallback(() => {
    if (isNarrow) {
      setOverflowActions(false);
      return;
    }
    const bar = barRef.current;
    const measureEl = actionsMeasureRef.current;
    if (!bar || !measureEl) return;
    const card = bar.closest<HTMLElement>(".table-card");
    const available = card
      ? Math.max(0, card.clientWidth - 16)
      : Math.max(
          0,
          (document.querySelector<HTMLElement>(".main")?.clientWidth ?? window.innerWidth) - 24,
        );
    const summaryWidth = summaryRef.current?.getBoundingClientRect().width ?? 0;
    const scopeWidth = scopeRef.current?.getBoundingClientRect().width ?? 0;
    const collapseWidth = collapseRef.current?.getBoundingClientRect().width ?? 0;
    const actionsWidth = measureEl.getBoundingClientRect().width;
    const style = getComputedStyle(bar);
    const gap = Number.parseFloat(style.columnGap || style.gap || "14") || 14;
    const padding =
      (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
    const border =
      (Number.parseFloat(style.borderLeftWidth) || 0) +
      (Number.parseFloat(style.borderRightWidth) || 0);
    setOverflowActions(
      shouldOverflowBulkActions({
        availableWidth: available,
        summaryWidth,
        scopeWidth,
        actionsWidth,
        collapseWidth,
        gap,
        padding,
        border,
      }),
    );
  }, [barRef, isNarrow]);

  useEffect(() => {
    if (!isNarrow) setMenuOpen(false);
  }, [isNarrow]);

  useEffect(() => {
    if (isNarrow || !overflowActions) setDesktopMenuOpen(false);
  }, [isNarrow, overflowActions]);

  useLayoutEffect(() => {
    measureOverflow();
  });

  useEffect(() => {
    if (isNarrow) return;
    const bar = barRef.current;
    if (!bar) return;
    const target =
      bar.closest<HTMLElement>(".table-card") ??
      document.querySelector<HTMLElement>(".main") ??
      bar.parentElement;
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measureOverflow);
    if (observer && target) observer.observe(target);
    window.addEventListener("resize", measureOverflow);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureOverflow);
    };
  }, [barRef, isNarrow, measureOverflow]);

  return (
    <section
      id={id}
      ref={barRef}
      tabIndex={-1}
      className="bulk-bar glass-dock"
      role="toolbar"
      aria-label={ariaLabel}
      data-guide={isGuide ? "true" : undefined}
    >
      {effectiveSrText ? (
        <span className="sr-only" role="status" aria-live="polite">
          {effectiveSrText}
        </span>
      ) : null}
      <div className="bulk-summary" ref={summaryRef}>
        <span className="bulk-count">{countText}</span>
        {effectiveSubParts.length > 0 ? (
          <>
            <span className="bulk-summary-sep" aria-hidden="true">
              {" "}
              ·{" "}
            </span>
            <span className="bulk-sub">{effectiveSubParts.join(" · ")}</span>
          </>
        ) : null}
      </div>
      {!isNarrow && selectionScope ? (
        <div className="bulk-scope" ref={scopeRef}>
          {selectionScope}
        </div>
      ) : null}
      {isNarrow ? (
        <>
          <BulkActionMenuTrigger
            open={menuOpen}
            controlsId={menuId}
            buttonRef={triggerRef}
            label={ariaLabel}
            onClick={() => setMenuOpen((open) => !open)}
          />
          {collapseButton}
          <BulkActionMenu
            id={menuId}
            open={menuOpen}
            anchorRef={triggerRef}
            onOpenChange={setMenuOpen}
            label={ariaLabel}
            summaryText={summaryText}
            actions={menuActions}
          />
        </>
      ) : (
        <div className="bulk-actions">
          {overflowActions ? (
            <>
              <BulkActionMenuTrigger
                open={desktopMenuOpen}
                controlsId={desktopMenuId}
                buttonRef={desktopMenuTriggerRef}
                label="更多批量操作"
                text="更多"
                onClick={() => setDesktopMenuOpen((open) => !open)}
              />
              <BulkActionMenu
                id={desktopMenuId}
                open={desktopMenuOpen}
                anchorRef={desktopMenuTriggerRef}
                onOpenChange={setDesktopMenuOpen}
                label={ariaLabel}
                summaryText={summaryText}
                actions={effectiveActions}
              />
            </>
          ) : (
            effectiveDesktopActions
          )}
          {collapseButton}
        </div>
      )}
      {!isNarrow ? (
        <div className="bulk-actions-measure" aria-hidden="true" inert>
          <div className="bulk-actions-measure-inner" ref={actionsMeasureRef}>
            {effectiveDesktopActions}
          </div>
        </div>
      ) : null}
    </section>
  );
}
