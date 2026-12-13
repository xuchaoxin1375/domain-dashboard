import { type AccountSummary, PROVIDER_LABELS } from "@domain-dashboard/shared";
import { Link } from "react-router";
import { useAccounts, useStatsSummary } from "../api/queries";
import { EmptyState } from "../components/EmptyState";
import { LoadingScreen } from "../components/LoadingScreen";
import { PageHeader } from "../components/PageHeader";
import { ProviderBadge } from "../components/ProviderBadge";
import { StatCard } from "../components/StatCard";
import { formatDate } from "../lib/format";

export function DashboardPage() {
  const accounts = useAccounts();
  const summary = useStatsSummary(new URLSearchParams());

  if (summary.isPending) return <LoadingScreen label="正在汇总域名数据…" />;
  if (summary.isError) return <LoadingScreen label="统计数据加载失败，请稍后重试。" />;

  const data = summary.data;
  if (!data) return <LoadingScreen />;

  const maxProvider = Math.max(...data.byProvider.map((entry) => entry.count), 1);
  const maxAccount = Math.max(...(accounts.data?.map((account) => account.domainCount) ?? []), 1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="域名总览"
        description="本地 SQLite 中已同步的域名资产、生命周期状态与名称服务器配置。"
        actions={
          <Link
            to="/domains"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            打开域名列表
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="全部域名"
          value={data.total}
          hint={`最近同步 ${formatDate(data.latestSyncAt)}`}
        />
        <StatCard label="正常" value={data.active} />
        <StatCard label="30 天内到期" value={data.expiring30} tone="warn" />
        <StatCard label="已过期" value={data.expired} tone="danger" />
        <StatCard label="停用" value={data.suspended} tone="danger" />
        <StatCard label="未知状态" value={data.unknown} tone="neutral" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">注册商分布</h2>
              <p className="mt-0.5 text-xs text-slate-500">按账号所属注册商统计</p>
            </div>
            <span className="text-xs text-slate-400">{data.byProvider.length} 家</span>
          </div>
          <div className="mt-4 space-y-3">
            {data.byProvider.length === 0 ? (
              <p className="text-sm text-slate-500">暂无数据。</p>
            ) : (
              data.byProvider.map((entry) => (
                <div key={entry.provider}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-800">
                      <ProviderBadge provider={entry.provider} />
                      {PROVIDER_LABELS[entry.provider]}
                    </span>
                    <span className="tabular-nums text-slate-500">{entry.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${(entry.count / maxProvider) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">账号连接</h2>
              <p className="mt-0.5 text-xs text-slate-500">默认只读，写操作需显式开启</p>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {accounts.isPending ? (
              <div className="space-y-2">
                <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
                <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
              </div>
            ) : accounts.isError ? (
              <p className="text-sm text-rose-600">账号列表加载失败。</p>
            ) : (accounts.data ?? []).length === 0 ? (
              <EmptyState
                title="还没有账号"
                description="Phase 1 接入真实注册商后，账号会显示在这里。"
              />
            ) : (
              (accounts.data ?? []).map((account) => (
                <AccountRow key={account.id} account={account} maxCount={maxAccount} />
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">TLD 分布</h2>
            <p className="mt-0.5 text-xs text-slate-500">当前筛选范围内的前 10 个后缀</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {data.byTld.map((entry) => (
            <div
              key={entry.tld}
              className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"
            >
              <span className="font-mono text-slate-700">.{entry.tld}</span>
              <span className="tabular-nums text-slate-500">{entry.count}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function AccountRow({ account, maxCount }: { account: AccountSummary; maxCount: number }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ProviderBadge provider={account.provider} />
          <span className="truncate text-sm font-medium text-slate-800">{account.label}</span>
        </div>
        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
          {account.domainCount}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-slate-400"
          style={{ width: `${(account.domainCount / maxCount) * 100}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-slate-400">
        {account.mode === "read_only" ? "只读" : "可写"} · 最近同步{" "}
        {formatDate(account.lastListSyncAt)}
      </p>
    </div>
  );
}
