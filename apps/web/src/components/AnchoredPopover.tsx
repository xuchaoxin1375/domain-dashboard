import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  clampPopoverWidth,
  clearPopoverWidth,
  loadPopoverWidth,
  type PopoverWidthConfig,
  savePopoverWidth,
} from "../lib/popover-width.js";
import { PopoverResizeHandle } from "./PopoverResizeHandle.js";
import { useAnchoredPopover } from "./useAnchoredPopover.js";

type AnchoredTarget = { readonly current: HTMLElement | null };

export type PopoverDismissReason = "escape" | "outside";

/** 共享的非模态锚定气泡外壳：.popover-panel + .popover-arrow，定位见 useAnchoredPopover。 */
export function AnchoredPopover({
  id,
  anchorRef,
  fallbackAnchorRef,
  maxWidth,
  resize,
  className,
  label,
  labelledBy,
  ariaDescribedBy,
  role = "dialog",
  portal = false,
  preferAbove,
  sidePlacement,
  onKeyDown,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  onDismiss,
  blockDismiss,
  children,
}: {
  id?: string;
  anchorRef?: AnchoredTarget;
  fallbackAnchorRef?: AnchoredTarget;
  maxWidth: number;
  resize?: PopoverWidthConfig;
  className?: string;
  label: string;
  labelledBy?: string;
  ariaDescribedBy?: string;
  role?: "dialog" | "menu" | "tooltip";
  portal?: boolean;
  preferAbove?: boolean;
  sidePlacement?: "right" | "left";
  onKeyDown?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onPointerEnter?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerLeave?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onFocus?: (event: ReactFocusEvent<HTMLDivElement>) => void;
  onBlur?: (event: ReactFocusEvent<HTMLDivElement>) => void;
  onDismiss?: (reason: PopoverDismissReason) => void;
  /** 内层菜单/说明浮层打开时阻止外部 pointerdown 直接关闭整个面板。 */
  blockDismiss?: () => boolean;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [resizedWidth, setResizedWidth] = useState(() =>
    resize ? loadPopoverWidth(resize.storageKey, resize) : maxWidth,
  );
  const previewWidth = useCallback(
    (next: number) => {
      if (!resize) return;
      setResizedWidth(clampPopoverWidth(next, resize));
    },
    [resize],
  );
  const commitWidth = useCallback(
    (next: number) => {
      if (!resize) return;
      const clamped = clampPopoverWidth(next, resize);
      setResizedWidth(clamped);
      savePopoverWidth(resize.storageKey, clamped);
    },
    [resize],
  );
  const resetWidth = useCallback(() => {
    if (!resize) return;
    setResizedWidth(resize.defaultWidth);
    clearPopoverWidth(resize.storageKey);
  }, [resize]);
  const activeMaxWidth = resize ? resizedWidth : maxWidth;
  useAnchoredPopover({
    panelRef,
    anchorRef,
    fallbackAnchorRef,
    maxWidth: activeMaxWidth,
    preferAbove,
    sidePlacement,
  });
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const blockDismissRef = useRef(blockDismiss);
  blockDismissRef.current = blockDismiss;

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const dismiss = onDismissRef.current;
      const panel = panelRef.current;
      if (!dismiss || !panel) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panel.contains(target)) return;
      const anchor = anchorRef?.current ?? fallbackAnchorRef?.current ?? null;
      // 触发按钮由自身 click 切换开合，避免在同一次点击中先按外部关闭再被重新打开。
      if (anchor?.contains(target)) return;
      if (blockDismissRef.current?.()) return;
      dismiss("outside");
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      const panel = panelRef.current;
      if (!panel) return;
      // 焦点在其他已打开的弹窗/抽屉内时，让该层优先处理 Esc（例如列宽拖动取消由 defaultPrevented 拦住）。
      const activeDialog = document.activeElement?.closest("dialog[open]");
      if (activeDialog && !activeDialog.contains(panel)) return;
      onDismissRef.current?.("escape");
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [anchorRef, fallbackAnchorRef]);

  const content = (
    <>
      <span className="popover-arrow glass-panel-arrow" aria-hidden="true" />
      {children}
      {resize ? (
        <PopoverResizeHandle
          config={resize}
          width={resizedWidth}
          onPreview={previewWidth}
          onCommit={commitWidth}
          onReset={resetWidth}
        />
      ) : null}
    </>
  );
  const sharedProps = {
    id,
    className: className ? `popover-panel glass-panel ${className}` : "popover-panel glass-panel",
    "aria-label": labelledBy ? undefined : label,
    "aria-labelledby": labelledBy,
    "aria-describedby": ariaDescribedBy,
    tabIndex: -1,
    onKeyDown,
    onPointerEnter,
    onPointerLeave,
    onFocus,
    onBlur,
  };
  const panel = (
    <div ref={panelRef} {...sharedProps} role={role}>
      {content}
    </div>
  );
  return portal && typeof document !== "undefined" ? createPortal(panel, document.body) : panel;
}
