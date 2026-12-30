import {
  type AccountSummary,
  DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  type DomainSummary,
} from "@domain-dashboard/shared";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useAccounts, useDomains, useSettings, useStats } from "../api/queries.js";
import { AccountStatusBadge } from "../components/AccountStatusBadge.js";
import { DuplicateDomainsBanner } from "../components/DuplicateDomainsBanner.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { PendingInitialSyncBanner } from "../components/PendingInitialSyncBanner.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { StatusBadge } from "../components/StatusBadge.js";
import { SyncActions } from "../components/SyncActions.js";
import { SyncFreshnessControl } from "../components/SyncFreshnessControl.js";
import { SyncRunPanel } from "../components/SyncRunPanel.js";
import {
  ACCOUNT_HEALTH_DEFAULT_LIMIT,
  ACCOUNT_HEALTH_STATUS_LABELS,
  type AccountHealthStatusFilter,
  buildAccountHealthView,
  RECENT_ACCOUNT_WINDOW_DAYS,
} from "../lib/account-health.js";
import { accountDataLabel } from "../lib/accounts.js";
import { daysUntil, formatDateShort, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { accountDisplayStatus } from "../lib/sync-scope.js";

const ATTENTION = new Set([
  "expired",
  "expiring",
  "suspended",
  "redemption",
  "grace",
  "pending_verification",
]);

function expiryText(domain: DomainSummary) {
  const days = daysUntil(domain.expiresAt);
  if (days === null) return "无到期数据";
  if (days < 0) return `已过期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天到期";
  return `${days} 天后`;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [showAllHealth, setShowAllHealth] = useState(false);
  const [healthStatusFilter, setHealthStatusFilter] = useState<AccountHealthStatusFilter | null>(
    null,
  );
  const statsQuery = useStats({});
  const accountsQuery = useAccounts();
  const settingsQuery = useSettings();
  const ignoreAuthFailedAccounts =
    settingsQuery.data?.domains.ignoreAuthFailedAccounts ?? DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS;
  const attentionQuery = useDomains({
    q: "",
    attention: "true",
    sort: "expiresAt",
    order: "asc",
    page: 1,
    pageSize: 200,
  });

  if (statsQuery.isPending || accountsQuery.isPending) {
    return <LoadingScreen label="正在加载概览…" />;
  }
  if (statsQuery.isError || accountsQuery.isError) {
    return (
      <div className="error-state">
        <span className="error-icon">
          <Icon name="alertCircle" size={20} />
        </span>
        <h3>概览加载失败</h3>
        <p>本地数据库暂时不可读。检查服务进程后重试；不会影响已保存的数据。</p>
        <button className="btn btn-primary" type="button" onClick={() => void statsQuery.refetch()}>
          <Icon name="refresh" size={15} /> 重试
        </button>
      </div>
    );
  }

  const stats = statsQuery.data;
  const accounts = accountsQuery.data?.items ?? [];
  const hasLiveAccounts = accounts.some((account) => account.kind === "live");
  if (accounts.length === 0) {
    return (
      <>
        <PageHeader title="概览" description="本地 SQLite 中的域名资产与委派状态。" />
        <EmptyState
          icon="users"
          title="还没有账号"
          description="先添加一个账号，概览才会有可统计的域名与账号健康数据。"
          action={
            <button className="btn btn-primary" type="button" onClick={() => navigate("/accounts")}>
              <Icon name="plus" size={15} /> 添加账号
            </button>
          }
        />
      </>
    );
  }

  const attentionGroups = new Map<string, DomainSummary[]>();
  for (const domain of attentionQuery.data?.items ?? []) {
    if (!ATTENTION.has(domain.statusNorm)) continue;
    const group = attentionGroups.get(domain.statusNorm) ?? [];
    group.push(domain);
    attentionGroups.set(domain.statusNorm, group);
  }
  const attentionOrder = [
    "expired",
    "expiring",
    "suspended",
    "redemption",
    "grace",
    "pending_verification",
  ];
  const attention: DomainSummary[] = [];
  for (let round = 0; attention.length < 6; round += 1) {
    let added = false;
    for (const status of attentionOrder) {
      const domain = attentionGroups.get(status)?.[round];
      if (domain) {
        attention.push(domain);
        added = true;
        if (attention.length === 6) break;
      }
    }
    if (!added) break;
  }
  attention.sort(
    (left, right) =>
      attentionOrder.indexOf(left.statusNorm) - attentionOrder.indexOf(right.statusNorm),
  );
  const attentionTotal = attentionQuery.data?.total ?? 0;
  const attentionSubtitle = attentionQuery.isPending
    ? "正在加载需要关注的域名…"
    : attentionQuery.isError
      ? "列表加载失败，可在下方重试"
      : attentionTotal === 0
        ? "当前没有需要关注的域名"
        : attentionTotal > attention.length
          ? `共 ${attentionTotal} 个，展示最紧急的 ${attention.length} 个；单击行查看域名详情`
          : `共 ${attentionTotal} 个；单击行查看域名详情`;
  const domainBuckets = stats.buckets;
  const healthView = buildAccountHealthView(accounts, { statusFilter: healthStatusFilter });
  const accountPreview = healthView.visibleAccounts;
  const remainingHealthAccounts = healthView.remainingAccounts;
  const { healthyCount, problemCount, uncheckedCount } = healthView;
  const healthStatusLabel = healthStatusFilter
    ? ACCOUNT_HEALTH_STATUS_LABELS[healthStatusFilter]
    : null;
  const healthStatusDetailLabel =
    healthStatusFilter === "problem" ? "需要处理（含认证失败）" : healthStatusLabel;
  const healthSubtitle = healthStatusFilter
    ? `仅显示${healthStatusDetailLabel}的账号；再次点击该状态返回重点账号视图`
    : showAllHealth
      ? "当前展开全部账号，完整列表在账号页"
      : `默认只显示有问题（认证失败/需要处理）或最近 ${RECENT_ACCOUNT_WINDOW_DAYS} 天添加的账号，最多 ${ACCOUNT_HEALTH_DEFAULT_LIMIT} 个`;
  const healthEmptyText = healthStatusFilter
    ? `当前没有${healthStatusDetailLabel}的账号。`
    : `当前没有需要处理或最近 ${RECENT_ACCOUNT_WINDOW_DAYS} 天添加的账号。`;
  const healthFooterCount = healthStatusFilter
    ? `显示 ${accountPreview.length} 个${healthStatusLabel}账号（共 ${accounts.length} 个）`
    : showAllHealth
      ? `显示全部 ${accounts.length} 个账号`
      : healthView.focusCount > accountPreview.length
        ? `显示 ${accountPreview.length} / ${healthView.focusCount} 个重点账号（共 ${accounts.length} 个）`
        : `显示 ${accountPreview.length} / ${accounts.length} 个账号`;

  function toggleHealthStatusFilter(status: AccountHealthStatusFilter) {
    setShowAllHealth(false);
    setHealthStatusFilter((current) => (current === status ? null : status));
  }

  function toggleShowAllHealth() {
    if (showAllHealth) {
      setShowAllHealth(false);
      return;
    }
    setHealthStatusFilter(null);
    setShowAllHealth(true);
  }

  function renderHealthAccountRow(account: AccountSummary) {
    const displayStatus = accountDisplayStatus(account);
    return (
      <button
        className="account-health-row health-row"
        type="button"
        key={account.id}
        onClick={() => navigate(`/accounts?q=${encodeURIComponent(account.label)}`)}
      >
        <span className="account-health-copy">
          <strong>{account.label}</strong>
          <span>
            <ProviderBadge provider={account.provider} /> · {relativeTime(account.lastCheckedAt)}
          </span>
        </span>
        <span
          className={`connection ${
            displayStatus === "normal" ? "ok" : displayStatus === "unknown" ? "unknown" : "bad"
          }`}
        >
          <span className="status-dot" />
          {DOMAIN_ACCOUNT_STATUS_LABELS[displayStatus]}
        </span>
        <span className="account-health-count">{account.domainCount}</span>
        <Icon name="chevronRight" size={14} className="row-chevron" />
      </button>
    );
  }

  const maxProvider = Math.max(...stats.byProvider.map((entry) => entry.count), 1);
  const buckets = stats.expiringBuckets;
  const bucketTotal = Object.values(buckets).reduce((sum, value) => sum + value, 0) || 1;
  const bucketParts = [
    ["expired", "var(--c-danger)"],
    ["within7", "var(--c-warning)"],
    ["within14", "var(--c-chart-expiry-14)"],
    ["within30", "var(--c-chart-expiry-30)"],
    ["within90", "var(--c-chart-expiry-90)"],
    ["beyond90", "var(--c-success)"],
    ["unknown", "var(--c-text-3)"],
  ] as const;

  return (
    <>
      <PageHeader
        title="概览"
        description="本地 SQLite 中的域名资产与账号分布；KPI 按唯一域名去重统计，重复域名取活跃账号与较新同步记录，全量刷新不修改 DNS 或名称服务器。"
        actions={
          <>
            <SyncFreshnessControl disabled={!hasLiveAccounts} />
            <SyncActions hasLiveAccounts={hasLiveAccounts} buttonClassName="btn-primary" />
          </>
        }
        meta={
          <>
            <span className="mock-pill">
              <i />
              {accountDataLabel(accounts)}
            </span>
            <span>最后同步 {relativeTime(stats.latestSyncedAt)}</span>
            <span>{accounts.length} 个账号</span>
          </>
        }
      />

      <SyncRunPanel />
      <DuplicateDomainsBanner />
      <PendingInitialSyncBanner />

      <div className="overview-stack">
        <section className="stat-band" aria-label="域名分类">
          <button
            className="stat-cell"
            type="button"
            onClick={() => navigate("/domains?bucket=active")}
          >
            <span className="stat-label">活跃账号域名</span>
            <span className="stat-value">{domainBuckets.active.toLocaleString("zh-CN")}</span>
            <Icon name="chevronRight" size={14} className="stat-go" />
          </button>
          <button
            className="stat-cell"
            type="button"
            onClick={() => navigate("/domains?bucket=stopped")}
          >
            <span className="stat-label">被停止解析</span>
            <span className="stat-value">{domainBuckets.stopped.toLocaleString("zh-CN")}</span>
            <Icon name="chevronRight" size={14} className="stat-go" />
          </button>
          <button
            className="stat-cell"
            type="button"
            onClick={() => navigate("/domains?bucket=account_blocked")}
          >
            <span className="stat-label">账号认证失败</span>
            <span className="stat-value">
              {domainBuckets.accountBlocked.toLocaleString("zh-CN")}
            </span>
            <Icon name="chevronRight" size={14} className="stat-go" />
          </button>
          <button
            className="stat-cell"
            type="button"
            onClick={() => navigate("/domains?bucket=all")}
          >
            <span className="stat-label">全部域名</span>
            <span className="stat-value">{domainBuckets.total.toLocaleString("zh-CN")}</span>
            <Icon name="chevronRight" size={14} className="stat-go" />
          </button>
          <div
            className="stat-cell stat-cell-static"
            title="按唯一域名去重后，出现在 2 个及以上账号下的域名数量（全库口径，不随筛选变化）"
          >
            <span className="stat-label">重复域名</span>
            <span className="stat-go" aria-hidden="true">
              <Icon name="info" size={14} />
            </span>
            <span className="stat-value">{stats.duplicateDomains.toLocaleString("zh-CN")}</span>
            <span className="sr-only">
              按唯一域名去重后，出现在 2 个及以上账号下的域名数量，全库口径，不随筛选变化
            </span>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">需要关注</h2>
              <p className="card-subtitle">{attentionSubtitle}</p>
            </div>
            <button
              className="btn-link"
              type="button"
              onClick={() => navigate("/domains?attention=1")}
            >
              查看全部
            </button>
          </div>
          {attentionQuery.isPending ? (
            <div className="attention-state muted">正在加载需要关注的域名…</div>
          ) : attentionQuery.isError ? (
            <div className="attention-state attention-state-error">
              <span>需要关注列表加载失败。</span>
              <button
                className="btn-link"
                type="button"
                onClick={() => void attentionQuery.refetch()}
              >
                重试
              </button>
            </div>
          ) : attention.length === 0 ? (
            <div className="attention-state attention-state-ok">
              <Icon name="checkCircle" size={17} />
              <span>当前没有需要关注的域名。</span>
            </div>
          ) : (
            <div className="attention-list">
              {attention.map((domain) => (
                <button
                  className="attention-row"
                  type="button"
                  key={domain.id}
                  onClick={() => navigate(`/domains?domain=${encodeURIComponent(domain.id)}`)}
                >
                  <span className="attention-domain">{domain.name}</span>
                  <span className="attention-status">
                    <StatusBadge
                      status={domain.statusNorm}
                      accountBlocked={domain.accountBlocked}
                      showScope
                    />
                  </span>
                  <span className="attention-expiry">
                    {formatDateShort(domain.expiresAt)}
                    <span className="expiry-relative">{expiryText(domain)}</span>
                  </span>
                  <span className="attention-account">
                    <span className="attention-account-label">{domain.accountLabel}</span>
                    <AccountStatusBadge
                      status={domain.accountStatus}
                      accountBlocked={domain.accountBlocked}
                      showScope
                    />
                  </span>
                  <Icon name="chevronRight" size={14} className="row-chevron" />
                </button>
              ))}
            </div>
          )}
        </section>

        <div className="distribution-grid">
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">到期分布</h2>
                <p className="card-subtitle">
                  {ignoreAuthFailedAccounts
                    ? "按唯一域名去重统计活跃账号域名（已忽略认证失败账号）；重复域名取活跃账号与最近同步记录，未知不并入正常"
                    : "按唯一域名去重统计全部本地域名；重复域名取活跃账号与最近同步记录，未知不并入正常"}
                </p>
              </div>
              <button
                className="btn-link"
                type="button"
                onClick={() => navigate("/domains?expiry=30d")}
              >
                查看即将到期
              </button>
            </div>
            <div className="card-body">
              <div className="distribution-bar" role="img" aria-label="到期分布">
                {bucketParts.map(([key, color]) => (
                  <span
                    key={key}
                    style={{ width: `${(buckets[key] / bucketTotal) * 100}%`, background: color }}
                    title={`${key}: ${buckets[key]}`}
                  />
                ))}
              </div>
              <div className="distribution-legend">
                {[
                  ["已过期", buckets.expired, "var(--c-danger)"],
                  ["7 天内", buckets.within7, "var(--c-warning)"],
                  ["8–14 天", buckets.within14, "var(--c-chart-expiry-14)"],
                  ["15–30 天", buckets.within30, "var(--c-chart-expiry-30)"],
                  ["31–90 天", buckets.within90, "var(--c-chart-expiry-90)"],
                  ["90 天以上", buckets.beyond90, "var(--c-success)"],
                  ["未知", buckets.unknown, "var(--c-text-3)"],
                ].map(([label, count, color]) => (
                  <span className="legend-item" key={String(label)}>
                    <span className="legend-swatch" style={{ background: String(color) }} />
                    {label}
                    <strong>{count}</strong>
                  </span>
                ))}
              </div>
            </div>
          </section>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">注册商分布</h2>
                <p className="card-subtitle">
                  {ignoreAuthFailedAccounts
                    ? "按唯一域名去重统计，不含账号认证失败账号"
                    : "按唯一域名去重统计全部本地域名"}
                </p>
              </div>
            </div>
            <div className="card-body provider-list">
              {stats.byProvider.map((entry) => (
                <div className="provider-row" key={entry.provider}>
                  <ProviderBadge provider={entry.provider} />
                  <div className="provider-meter">
                    <span style={{ width: `${Math.round((entry.count / maxProvider) * 100)}%` }} />
                  </div>
                  <strong>{entry.count}</strong>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">账号健康</h2>
              <p className="card-subtitle">{healthSubtitle}</p>
            </div>
            <button className="btn-link" type="button" onClick={() => navigate("/accounts")}>
              管理账号
            </button>
          </div>
          <div className="card-body">
            <fieldset className="health-summary" aria-label="按账号状态筛选">
              <button
                className="health-metric"
                type="button"
                aria-pressed={healthStatusFilter === "normal"}
                title={
                  healthStatusFilter === "normal" ? "取消筛选，返回重点账号" : "只显示正常账号"
                }
                onClick={() => toggleHealthStatusFilter("normal")}
              >
                <span>正常</span>
                <strong>{healthyCount}</strong>
              </button>
              <button
                className={`health-metric ${problemCount > 0 ? "bad" : ""}`}
                type="button"
                aria-pressed={healthStatusFilter === "problem"}
                title={
                  healthStatusFilter === "problem"
                    ? "取消筛选，返回重点账号"
                    : "只显示需要处理（含认证失败）的账号"
                }
                onClick={() => toggleHealthStatusFilter("problem")}
              >
                <span>需要处理</span>
                <strong>{problemCount}</strong>
              </button>
              <button
                className="health-metric"
                type="button"
                aria-pressed={healthStatusFilter === "unknown"}
                title={
                  healthStatusFilter === "unknown" ? "取消筛选，返回重点账号" : "只显示未检查账号"
                }
                onClick={() => toggleHealthStatusFilter("unknown")}
              >
                <span>未检查</span>
                <strong>{uncheckedCount}</strong>
              </button>
            </fieldset>

            {accountPreview.length === 0 ? (
              <div className="health-ok">
                <Icon name="checkCircle" size={17} />
                <span>{healthEmptyText}</span>
              </div>
            ) : (
              <div className="account-health">{accountPreview.map(renderHealthAccountRow)}</div>
            )}

            {remainingHealthAccounts.length > 0 ? (
              <div
                id="account-health-all-panel"
                className={`health-all-panel ${showAllHealth ? "is-open" : ""}`}
                aria-hidden={!showAllHealth}
              >
                <div className="health-all-inner">
                  <div className="account-health">
                    {remainingHealthAccounts.map(renderHealthAccountRow)}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="health-footer">
              <span>{healthFooterCount}</span>
              <span className="health-footer-links">
                {remainingHealthAccounts.length > 0 || showAllHealth ? (
                  <button
                    className="btn-link"
                    type="button"
                    aria-expanded={showAllHealth && remainingHealthAccounts.length > 0}
                    aria-controls={
                      remainingHealthAccounts.length > 0 ? "account-health-all-panel" : undefined
                    }
                    onClick={toggleShowAllHealth}
                  >
                    {showAllHealth ? "收起全部账号" : `显示全部账号（${accounts.length}）`}
                  </button>
                ) : null}
                {problemCount > 0 ? (
                  <button
                    className="btn-link"
                    type="button"
                    onClick={() => navigate("/accounts?status=attention")}
                  >
                    查看需要处理
                  </button>
                ) : null}
                <button className="btn-link" type="button" onClick={() => navigate("/accounts")}>
                  查看全部账号
                </button>
              </span>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
