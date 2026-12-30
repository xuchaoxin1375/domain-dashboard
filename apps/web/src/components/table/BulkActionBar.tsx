import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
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

/** 窄屏批量浮条的“操作”触发按钮；桌面端不渲染。 */
export function BulkActionMenuTrigger({
  open,
  controlsId,
  onClick,
  buttonRef,
  label,
}: {
  open: boolean;
  controlsId?: string;
  onClick: () => void;
  buttonRef?: { readonly current: HTMLButtonElement | null };
  label: string;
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
      <Icon name="sliders" size={15} /> 操作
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
  ariaLabel,
  countText,
  subParts = [],
  srText,
  desktopActions,
  actions,
  narrow,
}: {
  ariaLabel: string;
  countText: string;
  subParts?: readonly string[];
  srText?: string;
  desktopActions: ReactNode;
  actions: readonly BulkActionMenuItem[];
  /** 显式指定窄屏紧凑呈现；省略时按 800px 媒体查询判断。 */
  narrow?: boolean;
}) {
  const mediaNarrow = useMediaQuery(BULK_MENU_NARROW_QUERY);
  const isNarrow = narrow ?? mediaNarrow;
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const summaryText = [countText, ...subParts].join(" · ");

  useEffect(() => {
    if (!isNarrow) setMenuOpen(false);
  }, [isNarrow]);

  return (
    <section className="bulk-bar glass-dock" role="toolbar" aria-label={ariaLabel}>
      {srText ? (
        <span className="sr-only" role="status" aria-live="polite">
          {srText}
        </span>
      ) : null}
      <div className="bulk-summary">
        <span className="bulk-count">{countText}</span>
        {subParts.length > 0 ? (
          <>
            <span className="bulk-summary-sep" aria-hidden="true">
              {" "}
              ·{" "}
            </span>
            <span className="bulk-sub">{subParts.join(" · ")}</span>
          </>
        ) : null}
      </div>
      {isNarrow ? (
        <>
          <BulkActionMenuTrigger
            open={menuOpen}
            controlsId={menuId}
            buttonRef={triggerRef}
            label={ariaLabel}
            onClick={() => setMenuOpen((open) => !open)}
          />
          <BulkActionMenu
            id={menuId}
            open={menuOpen}
            anchorRef={triggerRef}
            onOpenChange={setMenuOpen}
            label={ariaLabel}
            summaryText={summaryText}
            actions={actions}
          />
        </>
      ) : (
        <div className="bulk-actions">{desktopActions}</div>
      )}
    </section>
  );
}
