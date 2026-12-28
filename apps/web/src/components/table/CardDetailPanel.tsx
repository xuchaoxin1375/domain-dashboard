import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../lib/icons.js";
import { useMediaQuery } from "../../lib/use-media.js";

const PUSH_DETAIL_QUERY = "(min-width: 801px)";

export interface CardDetailField {
  key: string;
  label: string;
  content: ReactNode;
  className?: string;
  title?: string;
}

export interface CardDetailAction {
  id: string;
  label: string;
  icon?: IconName;
  variant?: "primary" | "secondary";
  /** 默认在退出完成后执行并关闭面板；为 false 时立即执行且保持面板打开。 */
  closeOnSelect?: boolean;
  onSelect?: () => void;
  /** 原生外链动作；点击时关闭面板并交给浏览器/Electron 打开。 */
  href?: string;
  external?: boolean;
  disabled?: boolean;
  disabledReason?: string;
}

/**
 * 简洁卡片的通用“更多字段与操作”面板：
 * 桌面（>800px）为推开式右侧抽屉（非模态，主内容收缩让位、不覆盖分层）；
 * 窄屏（≤800px）为原生模态底部弹窗；两种形态都不改变卡片高度或撑开网格行。
 * 退出时先保持挂载播放退场，完成后再关闭并执行延后的目标动作。
 */
export function CardDetailPanel({
  title,
  closeLabel = "关闭更多字段",
  badges,
  fields,
  actions = [],
  onClose,
  pushBodyClass = "card-detail-pushed",
  className,
}: {
  title: string;
  closeLabel?: string;
  badges?: ReactNode;
  fields: readonly CardDetailField[];
  actions?: readonly CardDetailAction[];
  onClose: () => void;
  pushBodyClass?: string;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const isPush = useMediaQuery(PUSH_DETAIL_QUERY);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  function requestClose(afterExit?: () => void) {
    if (closingRef.current) return;
    closingRef.current = true;
    pendingActionRef.current = afterExit ?? null;
    setClosing(true);
  }

  useLayoutEffect(() => {
    if (!closing) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      onCloseRef.current();
      action?.();
    };
    const handleAnimationEnd = (event: AnimationEvent) => {
      if (event.target !== dialog) return;
      if (
        event.animationName === "filter-sheet-down" ||
        event.animationName === "card-detail-push-out"
      ) {
        finish();
      }
    };
    dialog.addEventListener("animationend", handleAnimationEnd);
    const timer = window.setTimeout(finish, 240);
    return () => {
      window.clearTimeout(timer);
      dialog.removeEventListener("animationend", handleAnimationEnd);
    };
  }, [closing]);

  useLayoutEffect(() => {
    if (!isPush) return;
    document.body.classList.add(pushBodyClass);
    return () => document.body.classList.remove(pushBodyClass);
  }, [isPush, pushBodyClass]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    if (!dialog.open) {
      if (isPush) dialog.show();
      else dialog.showModal();
    }
    dialog.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [isPush]);

  return (
    <dialog
      ref={dialogRef}
      className={`filter-sheet toolbar-sheet card-detail-panel${isPush ? " card-detail-push" : ""}${
        className ? ` ${className}` : ""
      }`}
      data-presentation={isPush ? "push" : "sheet"}
      data-state={closing ? "closing" : "open"}
      aria-labelledby={titleId}
      aria-modal={isPush ? undefined : "true"}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (isPush || closingRef.current || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        ) {
          requestClose();
        }
      }}
    >
      {isPush ? null : (
        <div className="filter-sheet-handle-wrap" aria-hidden="true">
          <span className="filter-sheet-handle" />
        </div>
      )}
      <div className="filter-sheet-header">
        <h2 id={titleId}>{title}</h2>
        <button
          className="filter-sheet-close"
          type="button"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={() => requestClose()}
        >
          <Icon name="x" size={17} />
        </button>
      </div>
      <div className="filter-sheet-body">
        {badges ? <div className="data-card-badges card-detail-panel-badges">{badges}</div> : null}
        {fields.length > 0 ? (
          <dl className="detail-pairs data-card-detail-pairs card-detail-panel-fields">
            {fields.map((field) => (
              <div key={field.key} style={{ display: "contents" }}>
                <dt>{field.label}</dt>
                <dd className={field.className} title={field.title}>
                  {field.content}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      {actions.length > 0 ? (
        <div className="filter-sheet-footer">
          {actions.map((action) => {
            const className = `btn btn-${action.variant ?? "secondary"} btn-sm`;
            const content = (
              <>
                {action.icon ? <Icon name={action.icon} size={13} /> : null} {action.label}
              </>
            );
            if (action.href && !action.disabled) {
              return (
                <a
                  key={action.id}
                  className={className}
                  href={action.href}
                  target={action.external ? "_blank" : undefined}
                  rel={action.external ? "noopener noreferrer" : undefined}
                  onClick={() => {
                    action.onSelect?.();
                    requestClose();
                  }}
                >
                  {content}
                </a>
              );
            }
            return (
              <button
                key={action.id}
                className={className}
                type="button"
                disabled={action.disabled}
                title={action.disabled ? action.disabledReason : undefined}
                onClick={() => {
                  if (action.disabled) return;
                  if (action.closeOnSelect === false) action.onSelect?.();
                  else requestClose(action.onSelect);
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </dialog>
  );
}
