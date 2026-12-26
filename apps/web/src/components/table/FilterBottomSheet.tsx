import { type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { Icon } from "../../lib/icons.js";

export type FilterSheetCloseReason = "close" | "escape" | "outside";

/**
 * 窄屏底部弹窗外壳：原生 <dialog> 顶部层提供模态背景 inert、焦点圈定与 Esc；
 * 打开时按 initialFocusRef 聚焦目标（缺省为容器本身），关闭（卸载）恢复先前焦点。
 */
export function FilterBottomSheet({
  id,
  title,
  closeLabel = "关闭筛选",
  className,
  initialFocusRef,
  footer,
  onClose,
  onEscapeRequest,
  children,
}: {
  id?: string;
  title: string;
  closeLabel?: string;
  className?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  footer?: ReactNode;
  onClose: (reason: FilterSheetCloseReason) => void;
  onEscapeRequest?: () => boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const escapeHandledRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onEscapeRequestRef = useRef(onEscapeRequest);
  onEscapeRequestRef.current = onEscapeRequest;

  function requestEscapeClose() {
    if (escapeHandledRef.current) return;
    escapeHandledRef.current = true;
    window.setTimeout(() => {
      escapeHandledRef.current = false;
    }, 0);
    if (onEscapeRequestRef.current?.()) return;
    onCloseRef.current("escape");
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const active = document.activeElement;
    previousFocusRef.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
    if (!dialog.open) dialog.showModal();
    const focusTarget = initialFocusRef?.current ?? dialog;
    focusTarget.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [initialFocusRef]);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      className={className ? `filter-sheet ${className}` : "filter-sheet"}
      aria-labelledby={titleId}
      aria-modal="true"
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        requestEscapeClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        requestEscapeClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        ) {
          onCloseRef.current("outside");
        }
      }}
    >
      <div className="filter-sheet-handle-wrap" aria-hidden="true">
        <span className="filter-sheet-handle" />
      </div>
      <div className="filter-sheet-header">
        <h2 id={titleId}>{title}</h2>
        <button
          className="filter-sheet-close"
          type="button"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={() => onCloseRef.current("close")}
        >
          <Icon name="x" size={17} />
        </button>
      </div>
      <div className="filter-sheet-body">{children}</div>
      {footer ? <div className="filter-sheet-footer">{footer}</div> : null}
    </dialog>
  );
}
