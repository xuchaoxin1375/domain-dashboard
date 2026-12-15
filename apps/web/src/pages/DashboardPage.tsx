import type { DomainSummary } from "@domain-dashboard/shared";
import { useNavigate } from "react-router";
import { useAccounts, useDomains, useStats } from "../api/queries.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { StatusBadge } from "../components/StatusBadge.js";
import { SyncFreshnessControl } from "../components/SyncFreshnessControl.js";
import { SyncRunPanel } from "../components/SyncRunPanel.js";
import { useSyncRunContext } from "../components/SyncRunProvider.js";
import { accountDataLabel } from "../lib/accounts.js";
import { daysUntil, formatDateShort, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { completedItemCount, isSyncRunActive } from "../lib/sync-runs.js";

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
  const { run, starting, start: startSync } = useSyncRunContext();
  const activeRun = isSyncRunActive(run) ? run : null;
  const statsQuery = useStats({});
  const accountsQuery = useAccounts();
  const attentionQuery = useDomains({
    q: "",
    attention: "true",
    bucket: "normal",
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
  const attention: DomainSummary[] = [];
  const order = ["expired", "expiring", "suspended", "redemption", "grace", "pending_verification"];
  for (let round = 0; attention.length < 6; round += 1) {
    let added = false;
    for (const status of order) {
      const domain = attentionGroups.get(status)?.[round];
      if (domain) {
        attention.push(domain);
        added = true;
        if (attention.length === 6) break;
      }
    }
    if (!added) break;
  }
  const domainBuckets = stats.buckets;
  const blockedAccountCount = accounts.filter(
    (account) => account.status === "error" && account.lastErrorCode === "PROVIDER_AUTH",
  ).length;
  const riskCount =
    stats.expiring7 + stats.suspended + stats.pendingVerification + domainBuckets.stopped;
  const riskParts: string[] = [];
  if (domainBuckets.stopped > 0) {
    riskParts.push(`${domainBuckets.stopped} 个域名被停止解析`);
  }
  if (blockedAccountCount > 0) {
    riskParts.push(
      `${blockedAccountCount} 个账号认证失败（${domainBuckets.accountBlocked} 个域名未计入默认总数）`,
    );
  }
  if (stats.expiring7 > 0) riskParts.push(`${stats.expiring7} 个域名将在 7 天内到期`);
  if (stats.pendingVerification > 0) {
    riskParts.push(`${stats.pendingVerification} 个域名处于待验证状态`);
  }
  const showRisk = riskParts.length > 0 || riskCount > 0;
  const attentionAccounts = accounts.filter((account) => account.status !== "connected");
  const healthyCount = accounts.filter((account) => account.status === "connected").length;
  const uncheckedCount = accounts.filter((account) => account.status === "unknown").length;
  const readWriteCount = accounts.filter((account) => account.mode === "read_write").length;
  const readOnlyCount = accounts.length - readWriteCount;
  const accountPreview = [...accounts]
    .sort(
      (a, b) =>
        (a.status === "error" ? 0 : a.status === "unknown" ? 1 : 2) -
          (b.status === "error" ? 0 : b.status === "unknown" ? 1 : 2) ||
        b.domainCount - a.domainCount ||
        a.label.localeCompare(b.label, "zh-CN"),
    )
    .slice(0, 5);
  const maxProvider = Math.max(...stats.byProvider.map((entry) => entry.count), 1);
  const buckets = stats.expiringBuckets;
  const bucketTotal = Object.values(buckets).reduce((sum, value) => sum + value, 0) || 1;
  const bucketParts = [
    ["expired", "var(--c-danger)"],
    ["within7", "var(--c-warning)"],
    ["within14", "#d19a2a"],
    ["within30", "#b58a3a"],
    ["within90", "#7c9a63"],
    ["beyond90", "var(--c-success)"],
    ["unknown", "var(--c-text-3)"],
  ] as const;

  return (
    <>
      <PageHeader
        title="概览"
        description="本地 SQLite 中的域名资产、生命周期状态与名称服务器配置。全量刷新会从所有真实账号拉取最新域名列表，不修改 DNS 或名称服务器。"
        actions={
          <>
            <SyncFreshnessControl disabled={!hasLiveAccounts} />
            <button
              className="btn btn-primary"
              type="button"
              disabled={Boolean(activeRun) || starting || !hasLiveAccounts}
              aria-busy={Boolean(activeRun) || starting}
              title={
                activeRun
                  ? "全量刷新进行中，可在下方或账号页查看进度、取消任务"
                  : !hasLiveAccounts
                    ? "没有可同步的真实账号"
                    : "从所有真实账号拉取最新域名列表，不改动 DNS 或名称服务器"
              }
              onClick={() => void startSync()}
            >
              {activeRun ? (
                <>
                  <Icon name="loader" size={15} className="spin" /> 刷新中{" "}
                  {completedItemCount(activeRun)}/{activeRun.summary.total}
                </>
              ) : starting ? (
                <>
                  <Icon name="loader" size={15} className="spin" /> 启动中…
                </>
              ) : (
                <>
                  <Icon name="refresh" size={15} /> 全量刷新
                </>
              )}
            </button>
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

      {showRisk ? (
        <div className="alert alert-warning dashboard-risk">
          <Icon name="alert" size={17} />
          <div>
            <strong>{riskParts.join("；")}</strong>。先处理高风险项，再执行批量变更。
          </div>
          <div className="alert-action">
            <button
              className="btn-link"
              type="button"
              onClick={() =>
                navigate(
                  domainBuckets.stopped > 0 ? "/domains?bucket=stopped" : "/domains?attention=1",
                )
              }
            >
              {domainBuckets.stopped > 0 ? "查看被停止解析" : "查看需要关注"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="stat-grid">
        <button className="stat" type="button" onClick={() => navigate("/domains")}>
          <span className="stat-head">
            <span className="stat-label">正常域名</span>
            <span className="stat-go" aria-hidden="true">
              <Icon name="chevronRight" size={14} />
            </span>
          </span>
          <span className="stat-value">{domainBuckets.normal.toLocaleString("zh-CN")}</span>
        </button>
        <button
          className="stat"
          type="button"
          onClick={() => navigate("/domains?bucket=account_blocked")}
        >
          <span className="stat-head">
            <span className="stat-label">所属账号被封</span>
            <span className="stat-go" aria-hidden="true">
              <Icon name="chevronRight" size={14} />
            </span>
          </span>
          <span className="stat-value">{domainBuckets.accountBlocked.toLocaleString("zh-CN")}</span>
        </button>
        <button className="stat" type="button" onClick={() => navigate("/domains?bucket=stopped")}>
          <span className="stat-head">
            <span className="stat-label">被停止解析</span>
            <span className="stat-go" aria-hidden="true">
              <Icon name="chevronRight" size={14} />
            </span>
          </span>
          <span className="stat-value">{domainBuckets.stopped.toLocaleString("zh-CN")}</span>
        </button>
        <button className="stat" type="button" onClick={() => navigate("/domains?bucket=all")}>
          <span className="stat-head">
            <span className="stat-label">全部域名</span>
            <span className="stat-go" aria-hidden="true">
              <Icon name="chevronRight" size={14} />
            </span>
          </span>
          <span className="stat-value">{domainBuckets.total.toLocaleString("zh-CN")}</span>
        </button>
      </div>

      <div className="dashboard-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">需要关注</h2>
              <p className="card-subtitle">按风险优先级排序，单击行查看域名详情</p>
            </div>
            <button
              className="btn-link"
              type="button"
              onClick={() => navigate("/domains?attention=1")}
            >
              查看全部
            </button>
          </div>
          <div className="attention-list" style={{ marginTop: 8 }}>
            {attention.length === 0 ? (
              <div className="card-body muted">当前没有需要处理的域名。</div>
            ) : (
              attention.map((domain) => (
                <button
                  className="attention-row"
                  type="button"
                  key={domain.id}
                  onClick={() => navigate(`/domains?domain=${encodeURIComponent(domain.id)}`)}
                >
                  <span className="attention-domain">{domain.name}</span>
                  <span>
                    <StatusBadge status={domain.statusNorm} />
                  </span>
                  <span className="attention-expiry">
                    {formatDateShort(domain.expiresAt)}
                    <span className="expiry-relative">{expiryText(domain)}</span>
                  </span>
                  <span className="attention-account">{domain.accountLabel}</span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">账号健康</h2>
              <p className="card-subtitle">优先展示需要处理的账号，完整列表在账号页</p>
            </div>
            <button className="btn-link" type="button" onClick={() => navigate("/accounts")}>
              管理账号
            </button>
          </div>
          <div className="card-body">
            <div className="health-summary">
              <div className="health-metric">
                <span>正常</span>
                <strong>{healthyCount}</strong>
              </div>
              <div className={`health-metric ${attentionAccounts.length > 0 ? "bad" : ""}`}>
                <span>需要处理</span>
                <strong>{attentionAccounts.length}</strong>
              </div>
              <div className="health-metric">
                <span>未检查</span>
                <strong>{uncheckedCount}</strong>
              </div>
            </div>

            {attentionAccounts.length === 0 ? (
              <div className="health-ok">
                <Icon name="checkCircle" size={17} />
                <span>所有账号连接正常。</span>
              </div>
            ) : null}

            <div className="account-health">
              {accountPreview.map((account) => (
                <button
                  className="account-health-row health-row"
                  type="button"
                  key={account.id}
                  onClick={() => navigate(`/accounts?q=${encodeURIComponent(account.label)}`)}
                >
                  <span className="account-health-copy">
                    <strong>{account.label}</strong>
                    <span>
                      <ProviderBadge provider={account.provider} /> ·{" "}
                      {account.mode === "read_write" ? "可写" : "只读"} ·{" "}
                      {relativeTime(account.lastCheckedAt)}
                    </span>
                  </span>
                  <span
                    className={`connection ${
                      account.status === "connected"
                        ? "ok"
                        : account.status === "error"
                          ? "bad"
                          : "unknown"
                    }`}
                  >
                    <span className="status-dot" />
                    {account.status === "connected"
                      ? "正常"
                      : account.status === "error" && account.lastErrorCode === "PROVIDER_AUTH"
                        ? "认证失败"
                        : account.status === "error"
                          ? "需要处理"
                          : "未检查"}
                  </span>
                  <span className="account-health-count">{account.domainCount}</span>
                  <Icon name="chevronRight" size={14} className="row-chevron" />
                </button>
              ))}
            </div>

            <div className="health-footer">
              <span>
                {accountPreview.length === accounts.length
                  ? `共 ${accounts.length} 个账号`
                  : `显示 ${accountPreview.length} / ${accounts.length} 个账号`}{" "}
                · 只读 {readOnlyCount} / 可写 {readWriteCount}
              </span>
              <span style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {attentionAccounts.length > 0 ? (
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

      <div className="distribution-grid" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">到期分布</h2>
              <p className="card-subtitle">按到期时间分组，仅统计当前正常分类；未知不并入正常</p>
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
                ["8–14 天", buckets.within14, "#d19a2a"],
                ["15–30 天", buckets.within30, "#b58a3a"],
                ["31–90 天", buckets.within90, "#7c9a63"],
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
              <p className="card-subtitle">按正常分类域名统计，不含被封账号与被停止解析</p>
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
    </>
  );
}
