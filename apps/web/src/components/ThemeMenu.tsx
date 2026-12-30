import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Icon, type IconName } from "../lib/icons.js";
import { setThemePreference, type ThemePreference, useTheme } from "../lib/theme.js";
import { revealOriginFromElement } from "../lib/theme-transition.js";
import { AnchoredPopover, type PopoverDismissReason } from "./AnchoredPopover.js";

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  description: string;
  icon: IconName;
}> = [
  {
    value: "system",
    label: "跟随系统",
    description: "随系统外观自动切换浅色或深色",
    icon: "monitor",
  },
  { value: "light", label: "浅色", description: "始终使用浅色界面", icon: "sun" },
  { value: "dark", label: "深色", description: "始终使用深色界面", icon: "moon" },
];

function effectiveLabel(effectiveTheme: "light" | "dark") {
  return effectiveTheme === "dark" ? "深色" : "浅色";
}

export function ThemeMenuPanel({
  id,
  anchorRef,
  preference,
  effectiveTheme,
  onChoose,
  onClose,
}: {
  id: string;
  anchorRef: { readonly current: HTMLElement | null };
  preference: ThemePreference;
  effectiveTheme: "light" | "dark";
  onChoose: (preference: ThemePreference) => void;
  onClose: (restoreFocus: boolean) => void;
}) {
  const optionsRef = useRef<HTMLDivElement>(null);
  const currentEffectiveLabel = effectiveLabel(effectiveTheme);

  useEffect(() => {
    const items = Array.from(
      optionsRef.current?.querySelectorAll<HTMLButtonElement>(".theme-menu-item") ?? [],
    );
    const selected = items.find((item) => item.getAttribute("aria-checked") === "true");
    (selected ?? items[0])?.focus({ preventScroll: true });
  }, []);

  function moveFocus(key: string) {
    const items = Array.from(
      optionsRef.current?.querySelectorAll<HTMLButtonElement>(".theme-menu-item") ?? [],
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
    onClose(reason === "escape");
  }

  return (
    <AnchoredPopover
      id={id}
      anchorRef={anchorRef}
      maxWidth={260}
      className="selection-scope-panel theme-menu-panel"
      label="主题设置"
      role="menu"
      portal
      onDismiss={dismiss}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node) {
          if (event.currentTarget.contains(next) || anchorRef.current?.contains(next)) return;
        }
        onClose(false);
      }}
    >
      <div className="selection-scope-content">
        <div className="row-context-menu-header theme-menu-head">
          <span className="theme-menu-head-main">
            <Icon
              name={
                preference === "system" ? "monitor" : effectiveTheme === "dark" ? "moon" : "sun"
              }
              size={13}
            />
            <span>外观主题</span>
          </span>
          <span className="theme-menu-current">当前：{currentEffectiveLabel}</span>
        </div>
        <div className="selection-scope-actions theme-menu-options" ref={optionsRef}>
          {THEME_OPTIONS.map((option) => {
            const checked = preference === option.value;
            return (
              <button
                key={option.value}
                className={`row-context-menu-item theme-menu-item${checked ? " is-selected" : ""}`}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => onChoose(option.value)}
              >
                <span className="row-context-menu-icon" aria-hidden="true">
                  <Icon name={option.icon} size={15} />
                </span>
                <span className="theme-menu-copy">
                  <span className="theme-menu-label">{option.label}</span>
                  <span className="theme-menu-desc">{option.description}</span>
                </span>
                <span className="theme-menu-check" aria-hidden="true">
                  {checked ? <Icon name="check" size={15} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </AnchoredPopover>
  );
}

/** Topbar theme switcher: system-follow default with explicit light/dark overrides. */
export function ThemeMenu() {
  const { preference, effectiveTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const currentEffectiveLabel = effectiveLabel(effectiveTheme);
  const preferenceLabel =
    preference === "system"
      ? `跟随系统（当前${currentEffectiveLabel}）`
      : effectiveLabel(preference);
  const triggerIcon: IconName = effectiveTheme === "dark" ? "moon" : "sun";

  function closeMenu(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function choose(nextPreference: ThemePreference) {
    const anchor = triggerRef.current;
    const revealOrigin = revealOriginFromElement(anchor);
    // Commit the closed menu before the old snapshot is taken so the menu does not ghost
    // through the outgoing theme.
    flushSync(() => setOpen(false));
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    setThemePreference(nextPreference, { revealOrigin });
  }

  return (
    <>
      <button
        ref={triggerRef}
        className="icon-btn theme-trigger"
        type="button"
        aria-label={`主题设置：${preferenceLabel}`}
        title={`主题设置：${preferenceLabel}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={triggerIcon} size={17} />
      </button>
      {open ? (
        <ThemeMenuPanel
          id={menuId}
          anchorRef={triggerRef}
          preference={preference}
          effectiveTheme={effectiveTheme}
          onChoose={choose}
          onClose={closeMenu}
        />
      ) : null}
    </>
  );
}
