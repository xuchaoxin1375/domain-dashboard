import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { logout } from "../api/client.js";
import { useAccounts, useAuthStatus, useStats } from "../api/queries.js";
import { accountDataLabel } from "../lib/accounts.js";
import { relativeTime } from "../lib/format.js";
import { Icon, type IconName } from "../lib/icons.js";
import { useMediaQuery } from "../lib/use-media.js";
import { LoadingScreen } from "./LoadingScreen.js";
import { Sidebar, type SidebarNavGroup } from "./Sidebar.js";

const NAV: Array<{
  group: string;
  items: Array<{ label: string; icon: IconName; path: string; badge?: "domains" | "accounts" }>;
}> = [
  {
    group: "监控",
    items: [
      { label: "概览", icon: "dashboard", path: "/" },
      { label: "域名", icon: "globe", path: "/domains", badge: "domains" },
    ],
  },
  {
    group: "操作",
    items: [
      { label: "名称服务器变更", icon: "network", path: "/nameservers/change" },
      { label: "账号", icon: "users", path: "/accounts", badge: "accounts" },
    ],
  },
];

const ROUTE_LABELS: Record<string, string> = {
  "/": "概览",
  "/domains": "域名",
  "/accounts": "账号",
  "/nameservers/change": "名称服务器变更",
};

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const accounts = useAccounts();
  const stats = useStats({});
  const auth = useAuthStatus();
  const passwordMode = auth.data?.authMode !== "off";
  const isWide = useMediaQuery("(min-width: 1025px)");
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [pinned, setPinned] = useState(() => {
    const stored = localStorage.getItem("domain-dashboard.sidebar-pinned");
    if (stored !== null) return stored !== "false";
    const legacy = localStorage.getItem("domain-dashboard.sidebar-collapsed");
    if (legacy !== null) return legacy !== "true";
    return true;
  });
  const sidebarCollapsed = isWide ? !pinned : !isMobile;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const globalSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.body.classList.toggle("mobile-nav-open", mobileOpen);
    return () => document.body.classList.remove("mobile-nav-open");
  }, [mobileOpen]);

  useEffect(() => {
    localStorage.setItem("domain-dashboard.sidebar-pinned", String(pinned));
  }, [pinned]);

  useEffect(() => {
    document.body.classList.toggle("sidebar-collapsed", sidebarCollapsed);
    return () => document.body.classList.remove("sidebar-collapsed");
  }, [sidebarCollapsed]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      globalSearchRef.current?.focus();
      globalSearchRef.current?.select();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  async function handleLogout() {
    try {
      await logout();
    } finally {
      queryClient.setQueryData(["auth"], {
        setupRequired: false,
        authenticated: false,
        user: null,
      });
      navigate("/login");
    }
  }

  function submitSearch() {
    const query = globalQuery.trim();
    navigate(query ? `/domains?q=${encodeURIComponent(query)}` : "/domains");
  }

  const navGroups: SidebarNavGroup[] = NAV.map((group) => ({
    label: group.group,
    items: group.items.map(({ badge, ...item }) => ({
      ...item,
      badge:
        badge === "domains"
          ? stats.data?.total
          : badge === "accounts"
            ? accounts.data?.items.length
            : undefined,
    })),
  }));

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <header className="topbar">
        <div className="brand-slot">
          <button
            className="icon-btn mobile-menu"
            type="button"
            aria-label="打开导航"
            onClick={() => setMobileOpen(true)}
          >
            <Icon name="menu" size={18} />
          </button>
          <span className="brand-mark" aria-hidden="true">
            D
          </span>
          <div className="brand-copy">
            <div className="brand-name">Domain Dashboard</div>
            <span className="brand-sub">本地域名控制台</span>
          </div>
        </div>
        <div className="topbar-main">
          <div className="breadcrumbs">
            <span>控制台</span>
            <Icon name="chevronRight" size={12} />
            <strong>{ROUTE_LABELS[location.pathname] ?? "概览"}</strong>
          </div>
          <label className="global-search">
            <span className="sr-only">全局搜索域名</span>
            <Icon name="search" size={15} />
            <input
              ref={globalSearchRef}
              type="search"
              placeholder="搜索域名…"
              aria-keyshortcuts="Control+K Meta+K"
              value={globalQuery}
              onChange={(event) => setGlobalQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") submitSearch();
              }}
            />
            <span className="kbd">Ctrl K</span>
          </label>
          <div className="topbar-right">
            <span className="mock-pill">
              <i />
              {accountDataLabel(accounts.data?.items ?? [])}
            </span>
            {passwordMode ? null : (
              <span className="mock-pill" title="DD_AUTH_MODE=off，仅监听 127.0.0.1">
                <i />
                免密模式
              </span>
            )}
            <span className="topbar-status">
              <Icon name="clock" size={14} /> 最后检查{" "}
              {relativeTime(stats.data?.latestSyncedAt ?? null)}
            </span>
            <details className="topbar-user">
              <summary className="icon-btn" aria-label="本地管理员菜单" title="本地管理员">
                <span className="avatar">LA</span>
              </summary>
              <div className="row-menu-panel">
                <div className="user-menu-head">
                  <strong>本地管理员</strong>
                  <span>单用户 · {window.location.host}</span>
                </div>
                {passwordMode ? (
                  <button type="button" onClick={() => void handleLogout()}>
                    <Icon name="logout" size={15} /> 退出登录
                  </button>
                ) : (
                  <div className="user-menu-note">
                    <strong>本地免密模式</strong>
                    <span>无需登录，仅监听 127.0.0.1</span>
                  </div>
                )}
              </div>
            </details>
          </div>
        </div>
      </header>

      <button
        className="mobile-overlay"
        type="button"
        aria-label="关闭导航"
        onClick={() => setMobileOpen(false)}
      />
      <Sidebar
        groups={navGroups}
        pathname={location.pathname}
        pinned={pinned}
        isWide={isWide}
        isMobile={isMobile}
        mobileOpen={mobileOpen}
        passwordMode={passwordMode}
        onTogglePinned={() => setPinned((value) => !value)}
        onCloseMobile={() => setMobileOpen(false)}
        onNavigate={(path) => navigate(path)}
      />

      <main className="main" id="main">
        <div className="main-inner">
          <Suspense fallback={<LoadingScreen label="正在加载页面…" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
