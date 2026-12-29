import {
  type ButtonHTMLAttributes,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnchoredPopover } from "../AnchoredPopover.js";

export interface ActionLimitButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> {
  disabled?: boolean;
  limitReason?: string | null;
}

/**
 * 带动作上限的共享按钮：超限时保持可聚焦，悬停、聚焦或点击只在按钮旁显示原因气泡；
 * 不会把某个动作的限制常驻在批量条摘要里，也不触发原动作。
 */
export function ActionLimitButton({
  disabled = false,
  limitReason,
  onClick,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  title,
  type = "button",
  ...rest
}: ActionLimitButtonProps) {
  const [hintOpen, setHintOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const hasLimitReason = Boolean(limitReason);
  // 批量条会换行：气泡锚定整条批量条，避免窄屏时盖住条内其他控件。
  const anchorRef = useMemo(
    () => ({
      get current() {
        return buttonRef.current?.closest<HTMLElement>(".bulk-bar") ?? buttonRef.current;
      },
    }),
    [],
  );

  useEffect(() => {
    if (!hasLimitReason) setHintOpen(false);
  }, [hasLimitReason]);

  const openHint = useCallback(() => {
    if (hasLimitReason) setHintOpen(true);
  }, [hasLimitReason]);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (hasLimitReason) {
      event.preventDefault();
      setHintOpen(true);
      return;
    }
    if (disabled) return;
    onClick?.(event);
  };

  return (
    <>
      <button
        {...rest}
        ref={buttonRef}
        type={type}
        disabled={!hasLimitReason && disabled}
        aria-disabled={hasLimitReason || undefined}
        aria-describedby={hasLimitReason && hintOpen ? hintId : undefined}
        title={hasLimitReason ? undefined : title}
        onClick={handleClick}
        onPointerEnter={(event: PointerEvent<HTMLButtonElement>) => {
          openHint();
          onPointerEnter?.(event);
        }}
        onPointerLeave={(event: PointerEvent<HTMLButtonElement>) => {
          if (document.activeElement !== buttonRef.current) setHintOpen(false);
          onPointerLeave?.(event);
        }}
        onFocus={(event: FocusEvent<HTMLButtonElement>) => {
          openHint();
          onFocus?.(event);
        }}
        onBlur={(event: FocusEvent<HTMLButtonElement>) => {
          setHintOpen(false);
          onBlur?.(event);
        }}
      />
      {hasLimitReason && limitReason && hintOpen ? (
        <AnchoredPopover
          id={hintId}
          anchorRef={anchorRef}
          maxWidth={320}
          className="action-limit-popover"
          label={limitReason}
          role="tooltip"
          portal
          preferAbove
          onDismiss={() => setHintOpen(false)}
        >
          <span className="action-limit-popover-text">{limitReason}</span>
        </AnchoredPopover>
      ) : null}
    </>
  );
}
