import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from "react";
import { Icon } from "../lib/icons.js";

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width,
  className,
  initialFocusRef,
  closeDisabled = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  className?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeDisabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const escapeHandledRef = useRef(false);
  const titleId = useId();

  function requestEscapeClose() {
    if (closeDisabled || escapeHandledRef.current) return;
    escapeHandledRef.current = true;
    window.setTimeout(() => {
      escapeHandledRef.current = false;
    }, 0);
    onClose();
  }

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const active = document.activeElement;
      previousFocusRef.current =
        active instanceof HTMLElement && active !== document.body ? active : null;
      dialog.showModal();
      initialFocusRef?.current?.focus();
    }
    if (!open && dialog.open) {
      dialog.close();
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    }
  }, [open, initialFocusRef]);

  useEffect(
    () => () => {
      const dialog = ref.current;
      if (dialog?.open) dialog.close();
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    },
    [],
  );

  return (
    <dialog
      ref={ref}
      className={className ? `modal ${className}` : "modal"}
      aria-labelledby={titleId}
      style={width ? ({ "--modal-width": `${width}px` } as CSSProperties) : undefined}
      onClose={closeDisabled ? () => undefined : onClose}
      onCancel={(event) => {
        event.preventDefault();
        requestEscapeClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        requestEscapeClose();
      }}
    >
      <div className="modal-shell">
        <div className="modal-header">
          <div className="modal-header-main">
            <h2 className="modal-title" id={titleId}>
              {title}
            </h2>
            {subtitle ? <p className="modal-sub">{subtitle}</p> : null}
          </div>
          <button
            className="icon-btn"
            type="button"
            aria-label="关闭"
            title={closeDisabled ? "正在校验或写入，请稍候" : "关闭"}
            disabled={closeDisabled}
            onClick={onClose}
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </dialog>
  );
}
