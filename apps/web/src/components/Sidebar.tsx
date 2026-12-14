import {
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "../lib/icons.js";

export interface SidebarNavItem {
  label: string;
  icon: IconName;
  path: string;
  badge?: number;
}

export interface SidebarNavGroup {
  label: string;
  items: SidebarNavItem[];
}

interface SidebarProps {
  groups: SidebarNavGroup[];
  pathname: string;
  pinned: boolean;
  isWide: boolean;
  isMobile: boolean;
  mobileOpen: boolean;
  passwordMode: boolean;
  onTogglePinned: () => void;
  onCloseMobile: () => void;
  onNavigate: (path: string) => void;
}

const HOVER_ENTER_MS = 110;
const HOVER_LEAVE_MS = 220;

function cancelTimer(timer: { current: number | null }): void {
  if (timer.current !== null) {
    window.clearTimeout(timer.current);
    timer.current = null;
  }
}

export function Sidebar({
  groups,
  pathname,
  pinned,
  isWide,
  isMobile,
  mobileOpen,
  passwordMode,
  onTogglePinned,
  onCloseMobile,
  onNavigate,
}: SidebarProps) {
  const [hoverPeek, setHoverPeek] = useState(false);
  const [focusPeek, setFocusPeek] = useState(false);
  const [forcedOpen, setForcedOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const suppressHover = useRef(false);
  const suppressFocus = useRef(false);
  const pressHold = useRef(false);
  const hostLabel = window.location.host;
  const isLocalHost = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(window.location.hostname);
  const accessLabel = passwordMode
    ? isLocalHost
      ? "密码模式 · 仅本机"
      : "密码模式 · 局域网"
    : "免密模式 · 仅监听 127.0.0.1";
  const enterTimer = useRef<number | null>(null);
  const leaveTimer = useRef<number | null>(null);
  const focusTimer = useRef<number | null>(null);

  const baseExpanded = isWide ? pinned : false;
  const peek =
    !isMobile && !(isWide && pinned) && (hoverPeek || focusPeek || (!isWide && forcedOpen));
  const expanded = isMobile || baseExpanded || peek;
  const isPeek = peek && !baseExpanded;

  const clearTimers = useCallback(() => {
    cancelTimer(enterTimer);
    cancelTimer(leaveTimer);
    cancelTimer(focusTimer);
  }, []);

  const dismissPeek = useCallback(() => {
    clearTimers();
    setHoverPeek(false);
    setFocusPeek(false);
    setForcedOpen(false);
    const active = document.activeElement;
    if (active instanceof HTMLElement && panelRef.current?.contains(active)) {
      suppressFocus.current = true;
      toggleRef.current?.focus();
    }
  }, [clearTimers]);

  const toggleSidebar = useCallback(() => {
    if (isMobile) return;
    clearTimers();
    setHoverPeek(false);
    setFocusPeek(false);
    const collapsing = isWide ? pinned : forcedOpen;
    if (collapsing && panelRef.current?.matches(":hover")) suppressHover.current = true;
    if (isWide) onTogglePinned();
    else setForcedOpen((value) => !value);
  }, [clearTimers, forcedOpen, isMobile, isWide, onTogglePinned, pinned]);

  useEffect(() => {
    return () => {
      cancelTimer(enterTimer);
      cancelTimer(leaveTimer);
      cancelTimer(focusTimer);
    };
  }, []);

  useEffect(() => {
    if (pinned) {
      setHoverPeek(false);
      setFocusPeek(false);
    }
  }, [pinned]);

  useEffect(() => {
    if (isMobile) {
      setHoverPeek(false);
      setFocusPeek(false);
    }
    if (isMobile || isWide) setForcedOpen(false);
  }, [isMobile, isWide]);

  useEffect(() => {
    void pathname;
    setForcedOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [mobileOpen]);

  useEffect(() => {
    if (!forcedOpen || isWide || isMobile) return;
    const handleOutside = (event: PointerEvent) => {
      if (
        panelRef.current &&
        event.target instanceof Node &&
        !panelRef.current.contains(event.target)
      ) {
        setForcedOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleOutside, true);
    return () => document.removeEventListener("pointerdown", handleOutside, true);
  }, [forcedOpen, isMobile, isWide]);

  useEffect(() => {
    if (!peek) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      dismissPeek();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [dismissPeek, peek]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (event.key !== "[" || typing || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [toggleSidebar]);

  useEffect(() => {
    const releaseHold = () => {
      pressHold.current = false;
    };
    window.addEventListener("pointerup", releaseHold);
    window.addEventListener("pointercancel", releaseHold);
    return () => {
      window.removeEventListener("pointerup", releaseHold);
      window.removeEventListener("pointercancel", releaseHold);
    };
  }, []);

  function handlePointerEnter() {
    if (isMobile || (isWide && pinned) || suppressHover.current || pressHold.current) return;
    cancelTimer(enterTimer);
    cancelTimer(leaveTimer);
    enterTimer.current = window.setTimeout(() => setHoverPeek(true), HOVER_ENTER_MS);
  }

  function handlePointerLeave() {
    suppressHover.current = false;
    pressHold.current = false;
    cancelTimer(enterTimer);
    cancelTimer(leaveTimer);
    leaveTimer.current = window.setTimeout(() => setHoverPeek(false), HOVER_LEAVE_MS);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (isMobile || (isWide && pinned) || event.button !== 0) return;
    pressHold.current = true;
    cancelTimer(enterTimer);
    cancelTimer(focusTimer);
  }

  function handlePointerUp() {
    if (!pressHold.current) return;
    pressHold.current = false;
    if (isMobile || (isWide && pinned)) return;
    cancelTimer(focusTimer);
    focusTimer.current = window.setTimeout(() => {
      const active = document.activeElement;
      if (
        !suppressFocus.current &&
        active instanceof HTMLElement &&
        active.matches(":focus-visible") &&
        panelRef.current?.contains(active)
      ) {
        setFocusPeek(true);
      }
    }, 0);
    if (suppressHover.current) return;
    cancelTimer(enterTimer);
    enterTimer.current = window.setTimeout(() => setHoverPeek(true), HOVER_ENTER_MS);
  }

  function handleFocusCapture(event: ReactFocusEvent<HTMLElement>) {
    if (isMobile || (isWide && pinned) || suppressFocus.current || pressHold.current) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.matches(":focus-visible")) setFocusPeek(true);
  }

  function handleBlurCapture(event: ReactFocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && panelRef.current?.contains(next)) return;
    suppressFocus.current = false;
    setFocusPeek(false);
  }

  return (
    <aside
      ref={panelRef}
      className={`sidebar ${expanded ? "is-expanded" : "is-collapsed"} ${isPeek ? "is-peek" : ""}`}
      aria-label="主导航"
      aria-hidden={isMobile && !mobileOpen ? true : undefined}
      inert={isMobile && !mobileOpen ? true : undefined}
      data-state={expanded ? "expanded" : "rail"}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
    >
      <div className="sidebar-inner">
        <div className="mobile-drawer-head">
          <span>导航</span>
          <button
            ref={closeRef}
            className="icon-btn"
            type="button"
            aria-label="关闭导航"
            onClick={onCloseMobile}
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="sidebar-instance" title={`当前实例：${hostLabel}`}>
          <span className="sidebar-instance-icon">
            <Icon name="server" size={16} />
            <span className="status-dot" style={{ background: "var(--c-success)" }} />
          </span>
          <span className="sidebar-instance-copy">
            <strong>本地实例</strong>
            <span>{hostLabel}</span>
          </span>
        </div>
        <nav className="nav-scroll" aria-label="控制台导航">
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-group-label" aria-hidden={expanded ? undefined : true}>
                <span>{group.label}</span>
              </div>
              {group.items.map((item) => {
                const active =
                  pathname === item.path ||
                  (item.path !== "/" && pathname.startsWith(`${item.path}/`));
                return (
                  <button
                    className={`nav-item ${active ? "active" : ""}`}
                    type="button"
                    key={item.path}
                    onClick={() => {
                      onCloseMobile();
                      onNavigate(item.path);
                    }}
                    title={expanded ? undefined : item.label}
                    aria-label={
                      item.badge !== undefined
                        ? `${item.label}，${item.badge.toLocaleString("zh-CN")} 个`
                        : item.label
                    }
                    aria-current={active ? "page" : undefined}
                  >
                    <span className="nav-icon">
                      <Icon name={item.icon} size={18} />
                    </span>
                    <span className="nav-label">{item.label}</span>
                    {item.badge !== undefined ? (
                      <span className="nav-badge">{item.badge.toLocaleString("zh-CN")}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user" title="本地管理员">
            <span className="avatar">LA</span>
            <span className="sidebar-user-copy">
              <strong>本地管理员</strong>
              <span>{accessLabel}</span>
            </span>
          </div>
          {isMobile ? null : (
            <button
              ref={toggleRef}
              className="sidebar-toggle"
              type="button"
              aria-pressed={isWide ? pinned : forcedOpen}
              aria-keyshortcuts="["
              aria-label={
                isWide
                  ? pinned
                    ? "收起侧栏"
                    : "固定展开侧栏"
                  : forcedOpen
                    ? "收起临时展开"
                    : "临时展开侧栏"
              }
              title={isWide ? (pinned ? "收起侧栏 ( [ )" : "固定展开侧栏 ( [ )") : "临时展开/收起"}
              onClick={toggleSidebar}
            >
              <span className="nav-icon">
                <Icon name={expanded ? "panelClose" : "panelOpen"} size={18} />
              </span>
              <span className="sidebar-toggle-label">
                {isWide ? (pinned ? "收起侧栏" : "固定展开") : forcedOpen ? "收起" : "临时展开"}
              </span>
              <span className="sidebar-toggle-kbd">
                <span className="kbd">[</span>
              </span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
