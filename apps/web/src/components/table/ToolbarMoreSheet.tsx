import {
  Children,
  type FocusEvent as ReactFocusEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "../../lib/icons.js";
import { useMediaQuery } from "../../lib/use-media.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";
import { FilterBottomSheet } from "./FilterBottomSheet.js";

export const TOOLBAR_MORE_HOVER_OPEN_DELAY_MS = 120;
export const TOOLBAR_MORE_HOVER_CLOSE_DELAY_MS = 200;
export const TOOLBAR_MORE_PANEL_WIDTH = 360;

export type ToolbarMoreSheetItem = {
  id: string;
  label: string;
  icon?: IconName;
  description?: string;
  badge?: string | number;
  ariaLabel?: string;
  onSelect: () => void;
};

type ToolbarMoreOpenSource = "trigger" | "hover";

/**
 * 单动作回放到行内时使用的按钮模板：与“更多操作”动作项共用标签、图标、计数徽标与
 * 可访问名，不新增私有按钮样式；点击直接执行，不再经过弹窗。
 */
export function ToolbarInlineAction({
  item,
  buttonRef,
  className,
}: {
  item: ToolbarMoreSheetItem;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
}) {
  return (
    <button
      ref={buttonRef}
      className={`btn btn-secondary btn-sm toolbar-inline-action${
        className ? ` ${className}` : ""
      }`}
      type="button"
      aria-label={item.ariaLabel ?? item.label}
      title={item.description ? `${item.label}：${item.description}` : item.label}
      onClick={item.onSelect}
    >
      {item.icon ? <Icon name={item.icon} size={14} /> : null}
      <span>{item.label}</span>
      {item.badge !== undefined && item.badge !== 0 ? (
        <span className="filter-trigger-count" aria-hidden="true">
          {item.badge}
        </span>
      ) : null}
    </button>
  );
}

function ToolbarMoreActions({
  items,
  onSelect,
}: {
  items: readonly ToolbarMoreSheetItem[];
  onSelect: (item: ToolbarMoreSheetItem) => void;
}) {
  return (
    <div className="toolbar-sheet-actions">
      {items.map((item) => (
        <button
          key={item.id}
          className="toolbar-sheet-action"
          type="button"
          aria-label={item.ariaLabel}
          onClick={() => onSelect(item)}
        >
          {item.icon ? (
            <span className="toolbar-sheet-action-icon" aria-hidden="true">
              <Icon name={item.icon} size={17} />
            </span>
          ) : null}
          <span className="toolbar-sheet-action-copy">
            <span className="toolbar-sheet-action-label">
              {item.label}
              {item.badge !== undefined && item.badge !== 0 ? (
                <span className="filter-trigger-count" aria-hidden="true">
                  {item.badge}
                </span>
              ) : null}
            </span>
            {item.description ? (
              <span className="toolbar-sheet-action-desc">{item.description}</span>
            ) : null}
          </span>
          <Icon name="chevronRight" size={16} />
        </button>
      ))}
    </div>
  );
}

/**
 * 共享的工具栏“更多操作”：触发按钮常驻工具栏单行。
 * - 桌面 >800px 使用共享 `AnchoredPopover` 锚定气泡（portal 到 body、宽 360px），复用
 *   `.popover-panel` 的视口/抽屉边界夹取与点外/Esc 关闭；鼠标悬停约 120ms 展开、
 *   移出按钮与气泡约 200ms 收起，点击切换；点击/键盘打开时焦点进入面板，Esc/关闭/
 *   选择动作后回焦“更多”按钮。
 * - 窄屏 ≤800px 继续复用 `FilterBottomSheet` 原生模态底部抽屉（无悬停自动展开）；
 *   打开/退出过渡、遮罩与动作交接语义保持不变。
 *
 * 收纳约定：只剩一个动作且没有附加分区时，应由宿主用 ToolbarInlineAction 直接行内
 * 显示该动作（见 planToolbarOverflow），不要打开只含一项的“更多操作”；没有动作也没有
 * 附加分区时不渲染“更多”按钮。`showTrigger=false` 可在保留组件实例的同时隐藏触发按钮，
 * 让已打开的弹层仍完成退出过渡（窄屏抽屉）。
 */
export function ToolbarMoreSheet({
  open,
  onOpenChange,
  items,
  triggerRef,
  triggerLabel = "更多",
  label = "更多操作",
  title = "更多操作",
  summary,
  triggerBadge,
  onBeforeOpen,
  className,
  showTrigger = true,
  narrow,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly ToolbarMoreSheetItem[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
  triggerLabel?: string;
  label?: string;
  title?: string;
  summary?: string;
  triggerBadge?: string | number;
  onBeforeOpen?: () => void;
  className?: string;
  /** 为 false 时只保留弹层生命周期，不渲染“更多”触发按钮。 */
  showTrigger?: boolean;
  /** 显式指定窄屏（≤800px）底部抽屉呈现；省略时按 800px 媒体查询自动判断。 */
  narrow?: boolean;
  children?: ReactNode;
}) {
  const panelId = useId();
  const titleId = useId();
  const mediaNarrow = useMediaQuery("(max-width: 800px)");
  const isSheet = narrow ?? mediaNarrow;
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const activeTriggerRef = triggerRef ?? internalTriggerRef;
  const [sheetMounted, setSheetMounted] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  const isSheetRef = useRef(isSheet);
  isSheetRef.current = isSheet;
  const previousSheetRef = useRef(isSheet);
  const openSourceRef = useRef<ToolbarMoreOpenSource>("trigger");
  const pendingItemRef = useRef<(() => void) | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const renderSheet = isSheet && (open || sheetMounted);
  const closingSheet = renderSheet && !open;
  const renderPopover = !isSheet && open;
  const hasChildren = Children.toArray(children).length > 0;

  function clearHoverOpenTimer() {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
  }

  function clearHoverCloseTimer() {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }

  function clearHoverTimers() {
    clearHoverOpenTimer();
    clearHoverCloseTimer();
  }

  function panelHasFocus() {
    if (typeof document === "undefined") return false;
    const panel = document.getElementById(panelId);
    const active = document.activeElement;
    return Boolean(panel && active instanceof Node && panel.contains(active));
  }

  function restoreTriggerFocus() {
    const trigger = activeTriggerRef.current;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  function requestOpen(source: ToolbarMoreOpenSource) {
    if (openRef.current) return;
    openSourceRef.current = source;
    onBeforeOpen?.();
    onOpenChange(true);
  }

  function scheduleHoverClose() {
    if (typeof window === "undefined") return;
    clearHoverCloseTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      hoverCloseTimerRef.current = null;
      if (!openRef.current || isSheetRef.current || openSourceRef.current !== "hover") return;
      if (panelHasFocus()) return;
      onOpenChange(false);
    }, TOOLBAR_MORE_HOVER_CLOSE_DELAY_MS);
  }

  useEffect(() => {
    if (open && isSheet) {
      pendingItemRef.current = null;
      setSheetMounted(true);
    }
    if (!open) {
      if (hoverOpenTimerRef.current !== null) {
        window.clearTimeout(hoverOpenTimerRef.current);
        hoverOpenTimerRef.current = null;
      }
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
    }
  }, [open, isSheet]);

  useEffect(() => {
    if (previousSheetRef.current === isSheet) return;
    previousSheetRef.current = isSheet;
    if (!openRef.current) return;
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    onOpenChange(false);
  }, [isSheet, onOpenChange]);

  useEffect(() => {
    if (sheetMounted || !pendingItemRef.current) return;
    const action = pendingItemRef.current;
    pendingItemRef.current = null;
    action();
  }, [sheetMounted]);

  useEffect(() => {
    if (!renderPopover || openSourceRef.current !== "trigger") return;
    const panel = document.getElementById(panelId);
    if (panel instanceof HTMLElement) panel.focus({ preventScroll: true });
  }, [renderPopover, panelId]);

  useEffect(
    () => () => {
      if (hoverOpenTimerRef.current !== null) window.clearTimeout(hoverOpenTimerRef.current);
      if (hoverCloseTimerRef.current !== null) window.clearTimeout(hoverCloseTimerRef.current);
    },
    [],
  );

  if (!showTrigger && !renderSheet && !renderPopover) return null;
  if (showTrigger && items.length === 0 && !hasChildren && !renderSheet && !renderPopover) {
    return null;
  }

  function handleTriggerClick() {
    clearHoverTimers();
    if (openRef.current) {
      if (openSourceRef.current === "hover") {
        // 悬停预览已展开时点击“更多”保持展开（转为固定来源），避免鼠标移入后停顿再点击反而收起。
        openSourceRef.current = "trigger";
        return;
      }
      onOpenChange(false);
      return;
    }
    requestOpen("trigger");
  }

  function handleTriggerPointerEnter(event: ReactPointerEvent<HTMLButtonElement>) {
    if (isSheet || event.pointerType !== "mouse") return;
    clearHoverCloseTimer();
    if (openRef.current) return;
    clearHoverOpenTimer();
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      if (openRef.current || isSheetRef.current) return;
      requestOpen("hover");
    }, TOOLBAR_MORE_HOVER_OPEN_DELAY_MS);
  }

  function handleTriggerPointerLeave(event: ReactPointerEvent<HTMLButtonElement>) {
    if (isSheet || event.pointerType !== "mouse") return;
    clearHoverOpenTimer();
    if (openRef.current && openSourceRef.current === "hover") scheduleHoverClose();
  }

  function handlePanelPointerEnter() {
    clearHoverCloseTimer();
  }

  function handlePanelPointerLeave(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || isSheetRef.current) return;
    if (openRef.current && openSourceRef.current === "hover" && !panelHasFocus()) {
      scheduleHoverClose();
    }
  }

  function handlePanelFocus() {
    clearHoverCloseTimer();
    if (openRef.current && openSourceRef.current === "hover") {
      openSourceRef.current = "trigger";
    }
  }

  function handlePanelBlur(event: ReactFocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node) {
      if (event.currentTarget.contains(next)) return;
      if (activeTriggerRef.current?.contains(next)) return;
    }
    clearHoverTimers();
    if (openRef.current) onOpenChange(false);
  }

  function dismissPopover(reason: PopoverDismissReason) {
    clearHoverTimers();
    onOpenChange(false);
    if (reason === "escape") restoreTriggerFocus();
  }

  function closePopoverFromButton() {
    clearHoverTimers();
    onOpenChange(false);
    restoreTriggerFocus();
  }

  function handlePopoverItemSelect(item: ToolbarMoreSheetItem) {
    clearHoverTimers();
    onOpenChange(false);
    restoreTriggerFocus();
    item.onSelect();
  }

  function handleSheetItemSelect(item: ToolbarMoreSheetItem) {
    if (closingSheet) return;
    pendingItemRef.current = item.onSelect;
    onOpenChange(false);
  }

  function handleSheetExited() {
    if (openRef.current) return;
    setSheetMounted(false);
  }

  const trigger = showTrigger ? (
    <button
      ref={activeTriggerRef}
      className="btn btn-secondary toolbar-more-trigger"
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      title={label}
      onClick={handleTriggerClick}
      onPointerEnter={handleTriggerPointerEnter}
      onPointerLeave={handleTriggerPointerLeave}
    >
      <Icon name="sliders" size={15} /> {triggerLabel}
      {triggerBadge !== undefined && triggerBadge !== 0 ? (
        <span className="filter-trigger-count" aria-hidden="true">
          {triggerBadge}
        </span>
      ) : null}
    </button>
  ) : null;

  const sheet = renderSheet ? (
    <FilterBottomSheet
      id={panelId}
      title={title}
      closeLabel={`关闭${title}`}
      className="toolbar-sheet"
      closing={closingSheet}
      onClose={() => {
        if (!closingSheet) onOpenChange(false);
      }}
      onExited={handleSheetExited}
    >
      {summary ? <p className="toolbar-sheet-summary">{summary}</p> : null}
      {hasChildren ? <div className="toolbar-sheet-extra">{children}</div> : null}
      <ToolbarMoreActions items={items} onSelect={handleSheetItemSelect} />
    </FilterBottomSheet>
  ) : null;

  const popover = renderPopover ? (
    <AnchoredPopover
      id={panelId}
      anchorRef={activeTriggerRef}
      maxWidth={TOOLBAR_MORE_PANEL_WIDTH}
      className="toolbar-more-panel"
      label={title}
      labelledBy={titleId}
      portal
      onDismiss={dismissPopover}
      onPointerEnter={handlePanelPointerEnter}
      onPointerLeave={handlePanelPointerLeave}
      onFocus={handlePanelFocus}
      onBlur={handlePanelBlur}
    >
      <div className="toolbar-more-head">
        <h2 id={titleId} className="toolbar-more-title">
          {title}
        </h2>
        <button
          className="icon-btn toolbar-more-close"
          type="button"
          aria-label={`关闭${title}`}
          title={`关闭${title}`}
          onClick={closePopoverFromButton}
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="popover-body toolbar-more-body">
        {summary ? <p className="toolbar-sheet-summary">{summary}</p> : null}
        {hasChildren ? <div className="toolbar-sheet-extra">{children}</div> : null}
        <ToolbarMoreActions items={items} onSelect={handlePopoverItemSelect} />
      </div>
    </AnchoredPopover>
  ) : null;

  if (!showTrigger) return sheet ?? popover;

  return (
    <div className={`toolbar-more${className ? ` ${className}` : ""}`}>
      {trigger}
      {sheet}
      {popover}
    </div>
  );
}
