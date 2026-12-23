import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { logout } from "../api/client.js";
import {
  useAccounts,
  useAuthStatus,
  useDomain,
  useHealthStatus,
  useStats,
} from "../api/queries.js";
import { accountDataLabel } from "../lib/accounts.js";
import { isWebBuildOutdated, readPageWebBuildId } from "../lib/build-version.js";
import { relativeTime } from "../lib/format.js";
import { Icon, type IconName } from "../lib/icons.js";
import type { LifecycleMenuAction } from "../lib/lifecycle.js";
import { completedItemCount, isSyncRunActive } from "../lib/sync-runs.js";
import { useMediaQuery } from "../lib/use-media.js";
import {
  type AppLifecycleController,
  AppLifecycleDialog,
  AppLifecycleScreen,
  useAppLifecycle,
} from "./AppLifecycle.js";
import { LoadingScreen } from "./LoadingScreen.js";
import { PageErrorBoundary } from "./PageErrorBoundary.js";
import { Sidebar, type SidebarNavGroup } from "./Sidebar.js";
import { SyncRunProvider, useSyncRunContext } from "./SyncRunProvider.js";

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
      { label: "注册局查询", icon: "search", path: "/whois" },
      { label: "批次历史", icon: "clock", path: "/nameservers/batches" },
      { label: "账号", icon: "users", path: "/accounts", badge: "accounts" },
    ],
  },
  {
    group: "系统",
    items: [{ label: "设置", icon: "sliders", path: "/settings" }],
  },
];

const ROUTE_CRUMBS: Record<string, Array<{ label: string; to?: string }>> = {
  "/": [{ label: "控制台", to: "/" }, { label: "概览" }],
  "/domains": [
    { label: "控制台", to: "/" },
    { label: "域名", to: "/domains" },
  ],
  "/accounts": [{ label: "控制台", to: "/" }, { label: "账号" }],
  "/nameservers/change": [
    { label: "控制台", to: "/" },
    { label: "域名", to: "/domains" },
    { label: "名称服务器变更" },
  ],
  "/nameservers/batches": [{ label: "控制台", to: "/" }, { label: "批次历史" }],
  "/whois": [{ label: "控制台", to: "/" }, { label: "注册局查询" }],
  "/settings": [{ label: "控制台", to: "/" }, { label: "设置" }],
};

export function AppShell() {
  const auth = useAuthStatus();
  const queryClient = useQueryClient();
  const lifecycle = useAppLifecycle(auth.data?.runtime, queryClient);
  if (lifecycle.screen) {
    return (
      <AppLifecycleScreen
        screen={lifecycle.screen}
        onReload={lifecycle.reloadPage}
        onDismiss={lifecycle.dismissScreen}
      />
    );
  }
  return (
    <>
      <SyncRunProvider>
        <AppShellContent lifecycle={lifecycle} />
      </SyncRunProvider>
      <AppLifecycleDialog
        dialog={lifecycle.dialog}
        onClose={lifecycle.closeDialog}
        onConfirm={lifecycle.confirmAction}
      />
    </>
  );
}

function AppShellContent({ lifecycle }: { lifecycle: AppLifecycleController }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const accounts = useAccounts();
  const health = useHealthStatus();
  const stats = useStats({});
  const auth = useAuthStatus();
  const syncRun = useSyncRunContext();
  const buildChanged = health.data?.buildChanged === true;
  const frontendBuildOutdated = isWebBuildOutdated(readPageWebBuildId(), health.data?.webBuildId);
  const activeSyncRun = isSyncRunActive(syncRun.run) ? syncRun.run : null;
  const searchParams = new URLSearchParams(location.search);
  const activeDomainId = location.pathname === "/domains" ? searchParams.get("domain") : null;
  const accountFilterIds =
    location.pathname === "/domains"
      ? [...new Set(searchParams.getAll("accountId").filter(Boolean))]
      : [];
  const activeAccountId = accountFilterIds.length === 1 ? accountFilterIds[0] : null;
  const scopedAccount = activeAccountId
    ? accounts.data?.items.find((account) => account.id === activeAccountId)
    : undefined;
  const activeDomain = useDomain(activeDomainId);
  const hostLabel = window.location.host;
  const passwordMode = auth.data?.authMode !== "off";
  const lanAccess = Boolean(auth.data?.lanAccess);
  const isWide = useMediaQuery("(min-width: 1025px)");
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [dismissedBuildChanged, setDismissedBuildChanged] = useState(false);
  const [dismissedOutdatedWebBuildId, setDismissedOutdatedWebBuildId] = useState<string | null>(
    null,
  );
  const serverWebBuildId = health.data?.webBuildId ?? null;
  const showBuildChangedNotice = buildChanged && !dismissedBuildChanged;
  const showOutdatedBuildNotice =
    frontendBuildOutdated && serverWebBuildId !== dismissedOutdatedWebBuildId;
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
  const userMenuRef = useRef<HTMLDetailsElement>(null);
  const userMenuSummaryRef = useRef<HTMLElement>(null);
  const dialogOpenRef = useRef(lifecycle.dialog !== null);
  const lifecycleActions = lifecycle.capabilities.actions;
  const hasLifecycleActions =
    lifecycleActions.quitApp || lifecycleActions.stopService || lifecycleActions.restartService;

  function chooseLifecycleAction(action: LifecycleMenuAction) {
    if (userMenuRef.current) userMenuRef.current.open = false;
    lifecycle.requestAction(action);
  }

  useEffect(() => {
    if (!buildChanged) setDismissedBuildChanged(false);
  }, [buildChanged]);

  useEffect(() => {
    document.body.classList.toggle("mobile-nav-open", mobileOpen);
    return () => document.body.classList.remove("mobile-nav-open");
  }, [mobileOpen]);

  useEffect(() => {
    localStorage.setItem("domain-dashboard.sidebar-pinned", String(pinned));
  }, [pinned]);

  useEffect(() => {
    const isOpen = lifecycle.dialog !== null;
    if (dialogOpenRef.current && !isOpen) {
      const timer = window.setTimeout(() => userMenuSummaryRef.current?.focus(), 0);
      dialogOpenRef.current = isOpen;
      return () => window.clearTimeout(timer);
    }
    dialogOpenRef.current = isOpen;
  }, [lifecycle.dialog]);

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

  const routeCrumbs = location.pathname.startsWith("/nameservers/batches/")
    ? [
        { label: "控制台", to: "/" },
        { label: "批次历史", to: "/nameservers/batches" },
        { label: "批次详情" },
      ]
    : (ROUTE_CRUMBS[location.pathname] ?? [{ label: "控制台", to: "/" }, { label: "概览" }]);
  const crumbs =
    location.pathname === "/domains" && activeDomainId
      ? (() => {
          const next = new URLSearchParams(location.search);
          next.delete("domain");
          const listSearch = next.toString();
          return [
            { label: "控制台", to: "/" },
            { label: "域名", to: `/domains${listSearch ? `?${listSearch}` : ""}` },
            { label: activeDomain.data?.name ?? "域名详情", current: true, mono: true },
          ];
        })()
      : location.pathname === "/domains" && activeAccountId
        ? [
            { label: "控制台", to: "/" },
            { label: "账号", to: "/accounts" },
            {
              label: scopedAccount ? `${scopedAccount.label} 的域名` : "账号域名",
              current: true,
            },
          ]
        : routeCrumbs.map((crumb, index) => ({
            ...crumb,
            current: index === routeCrumbs.length - 1,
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
          <Link className="brand-home" to="/" aria-label="Domain Dashboard，返回概览">
            <span className="brand-mark" aria-hidden="true">
              D
            </span>
            <div className="brand-copy">
              <div className="brand-name">Domain Dashboard</div>
              <span className="brand-sub">本地域名控制台</span>
            </div>
          </Link>
        </div>
        <div className="topbar-main">
          <nav className="breadcrumbs" aria-label="面包屑">
            <ol>
              {crumbs.map((crumb, index) => (
                <li key={`${crumb.label}-${crumb.to ?? "current"}`}>
                  {index > 0 ? <Icon name="chevronRight" size={12} /> : null}
                  {"current" in crumb && crumb.current ? (
                    <strong
                      className={"mono" in crumb && crumb.mono ? "mono" : undefined}
                      aria-current="page"
                    >
                      {crumb.label}
                    </strong>
                  ) : crumb.to ? (
                    <Link className="breadcrumb-link" to={crumb.to}>
                      {crumb.label}
                    </Link>
                  ) : (
                    <span>{crumb.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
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
            <span className="topbar-instance" title={`当前实例：${hostLabel}`}>
              <span className="topbar-instance-icon">
                <Icon name="server" size={15} />
                <span className="status-dot" />
              </span>
              <span className="topbar-instance-copy">
                <strong>本地实例</strong>
                <span className="mono">{hostLabel}</span>
              </span>
            </span>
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
            {activeSyncRun ? (
              <Link
                className="topbar-sync"
                to="/accounts"
                aria-label={`同步任务进行中：已完成 ${completedItemCount(activeSyncRun)}/${activeSyncRun.summary.total} 个账号，查看进度`}
              >
                <Icon name="loader" size={14} className="spin" />
                <span>
                  同步中 {completedItemCount(activeSyncRun)}/{activeSyncRun.summary.total}
                </span>
              </Link>
            ) : null}
            <span className="topbar-status">
              <Icon name="clock" size={14} /> 最后同步{" "}
              {relativeTime(stats.data?.latestSyncedAt ?? null)}
            </span>
            <details className="topbar-user" ref={userMenuRef}>
              <summary
                ref={userMenuSummaryRef}
                className="icon-btn"
                aria-label="本地管理员菜单"
                title="本地管理员"
              >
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
                {hasLifecycleActions ? (
                  <div className="user-menu-section">
                    <div className="user-menu-section-label">应用控制</div>
                    {lifecycleActions.restartService ? (
                      <button type="button" onClick={() => chooseLifecycleAction("restart")}>
                        <Icon name="rotate" size={15} /> 重启服务
                      </button>
                    ) : null}
                    {lifecycleActions.stopService ? (
                      <button type="button" onClick={() => chooseLifecycleAction("stop")}>
                        <Icon name="square" size={15} /> 停止服务
                      </button>
                    ) : null}
                    {lifecycleActions.quitApp ? (
                      <button type="button" onClick={() => chooseLifecycleAction("quit")}>
                        <Icon name="power" size={15} /> 退出应用
                      </button>
                    ) : null}
                  </div>
                ) : null}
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
        lanAccess={lanAccess}
        onTogglePinned={() => setPinned((value) => !value)}
        onCloseMobile={() => setMobileOpen(false)}
        onNavigate={(path) => navigate(path)}
      />

      <main className="main" id="main">
        {showBuildChangedNotice ? (
          <div className="restart-notice" role="status">
            <span className="restart-notice-icon" aria-hidden="true">
              <Icon name="alert" size={16} />
            </span>
            <div className="restart-notice-copy">
              <strong>服务代码已更新，待重启</strong>
              <span>当前页面仍由旧构建提供服务。</span>
              {lifecycleActions.restartService ? null : (
                <span>
                  请在服务器本机运行 <code className="restart-notice-cmd">pnpm ops restart</code>。
                </span>
              )}
            </div>
            <div className="restart-notice-actions">
              {lifecycleActions.restartService ? (
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => lifecycle.requestAction("restart")}
                >
                  <Icon name="rotate" size={14} /> 重启服务
                </button>
              ) : null}
              <button
                className="icon-btn restart-notice-close"
                type="button"
                aria-label="关闭待重启提示"
                title="关闭提示"
                onClick={() => setDismissedBuildChanged(true)}
              >
                <Icon name="x" size={15} />
              </button>
            </div>
          </div>
        ) : null}
        {showOutdatedBuildNotice ? (
          <div className="restart-notice" role="status">
            <span className="restart-notice-icon" aria-hidden="true">
              <Icon name="refresh" size={16} />
            </span>
            <div className="restart-notice-copy">
              <strong>页面已有新版本</strong>
              <span>当前标签页仍使用旧构建资源，刷新后加载最新页面；未保存的输入不会保留。</span>
            </div>
            <div className="restart-notice-actions">
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={lifecycle.reloadPage}
              >
                <Icon name="refresh" size={14} /> 刷新页面
              </button>
              <button
                className="icon-btn restart-notice-close"
                type="button"
                aria-label="关闭新版本提示"
                title="关闭提示"
                onClick={() => setDismissedOutdatedWebBuildId(serverWebBuildId)}
              >
                <Icon name="x" size={15} />
              </button>
            </div>
          </div>
        ) : null}
        <div className="main-inner">
          <PageErrorBoundary variant="route" resetKey={`${location.pathname}${location.search}`}>
            <Suspense fallback={<LoadingScreen label="正在加载页面…" />}>
              <Outlet />
            </Suspense>
          </PageErrorBoundary>
        </div>
      </main>
    </div>
  );
}
