import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { logout } from "../api/client.js";
import { useAccounts, useStats } from "../api/queries.js";
import { relativeTime } from "../lib/format.js";
import { Icon, type IconName } from "../lib/icons.js";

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
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("domain-dashboard.sidebar-collapsed") === "true",
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");

  useEffect(() => {
    document.body.classList.toggle("mobile-nav-open", mobileOpen);
    return () => document.body.classList.remove("mobile-nav-open");
  }, [mobileOpen]);

  useEffect(() => {
    localStorage.setItem("domain-dashboard.sidebar-collapsed", String(collapsed));
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    return () => document.body.classList.remove("sidebar-collapsed");
  }, [collapsed]);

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

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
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
          <button
            className="icon-btn brand-toggle"
            type="button"
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
            onClick={() => setCollapsed((value) => !value)}
          >
            <Icon name={collapsed ? "panelOpen" : "panelClose"} size={16} />
          </button>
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
              type="search"
              placeholder="搜索域名…"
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
              Mock 数据
            </span>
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
                  <span>单用户 · 127.0.0.1</span>
                </div>
                <button type="button" onClick={() => void handleLogout()}>
                  <Icon name="logout" size={15} /> 退出登录
                </button>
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
      <aside className="sidebar" aria-label="主导航">
        <div className="sidebar-inner">
          <div className="mobile-drawer-head">
            <span>导航</span>
            <button
              className="icon-btn"
              type="button"
              aria-label="关闭导航"
              onClick={() => setMobileOpen(false)}
            >
              <Icon name="x" size={18} />
            </button>
          </div>
          <div className="local-card">
            <strong>
              <span className="status-dot" style={{ background: "var(--c-success)" }} />
              本地实例
            </strong>
            <code>127.0.0.1:8765</code>
            所有数据保存在本机 SQLite
          </div>
          <nav className="nav-scroll" aria-label="控制台导航">
            {NAV.map((group) => (
              <div className="nav-group" key={group.group}>
                <div className="nav-group-label">{group.group}</div>
                {group.items.map((item) => {
                  const active =
                    location.pathname === item.path ||
                    (item.path === "/domains" && location.pathname.startsWith("/domains"));
                  const badge =
                    item.badge === "domains"
                      ? stats.data?.total
                      : item.badge === "accounts"
                        ? accounts.data?.items.length
                        : undefined;
                  return (
                    <button
                      className={`nav-item ${active ? "active" : ""}`}
                      type="button"
                      key={item.path}
                      onClick={() => {
                        setMobileOpen(false);
                        navigate(item.path);
                      }}
                      title={item.label}
                    >
                      <span className="nav-icon">
                        <Icon name={item.icon} size={18} />
                      </span>
                      <span className="nav-label">{item.label}</span>
                      {badge !== undefined ? (
                        <span className="nav-badge">{badge.toLocaleString("zh-CN")}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-footer">
            <div className="sidebar-footer-row">
              <button className="sidebar-user" type="button" title="本地管理员">
                <span className="avatar">LA</span>
                <span className="sidebar-user-copy">
                  <strong>本地管理员</strong>
                  <span>只读保护由账号控制</span>
                </span>
              </button>
              <button
                className="icon-btn sidebar-footer-toggle"
                type="button"
                aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
                onClick={() => setCollapsed((value) => !value)}
              >
                <Icon name={collapsed ? "panelOpen" : "panelClose"} size={16} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="main" id="main">
        <div className="main-inner">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
