import { NORMALIZED_STATUSES, PROVIDER_LABELS, STATUS_LABELS } from "@domain-dashboard/shared";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useDomains } from "../api/queries";
import { DomainDetailDialog } from "../components/DomainDetailDialog";
import { DomainTable } from "../components/DomainTable";
import { EmptyState } from "../components/EmptyState";
import { LoadingScreen } from "../components/LoadingScreen";
import { PageHeader } from "../components/PageHeader";

const EXPIRY_OPTIONS = [
  { value: "", label: "全部到期状态" },
  { value: "30d", label: "30 天内到期" },
  { value: "14d", label: "14 天内到期" },
  { value: "7d", label: "7 天内到期" },
  { value: "expired", label: "已过期" },
  { value: "grace", label: "宽限期" },
  { value: "redemption", label: "赎回期" },
];

export function DomainsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const params = new URLSearchParams(searchParams);
  if (!params.get("page")) params.set("page", "1");
  if (!params.get("pageSize")) params.set("pageSize", "25");
  if (!params.get("sort")) params.set("sort", "name");

  const query = useDomains(params);
  const page = Math.max(1, Number(params.get("page") ?? "1"));
  const pageSize = Math.max(1, Number(params.get("pageSize") ?? "25"));
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / pageSize));

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set("page", "1");
    setSearchParams(next, { replace: true });
  }

  function updatePageSize(value: string) {
    const next = new URLSearchParams(searchParams);
    next.set("pageSize", value);
    next.set("page", "1");
    setSearchParams(next, { replace: true });
  }

  function updateSort(value: string) {
    const next = new URLSearchParams(searchParams);
    next.set("sort", value);
    next.set("page", "1");
    setSearchParams(next, { replace: true });
  }

  function goToPage(nextPage: number) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(nextPage));
    setSearchParams(next, { replace: true });
  }

  if (query.isPending) return <LoadingScreen label="正在加载域名列表…" />;
  if (query.isError) return <LoadingScreen label="域名列表加载失败，请稍后重试。" />;

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inventory"
        title="域名"
        description="服务端分页与筛选；列表只读取本地缓存，不触发注册商同步。"
      />

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-[1.4fr_repeat(3,minmax(0,1fr))]">
          <label className="relative">
            <span className="sr-only">搜索域名</span>
            <svg
              viewBox="0 0 24 24"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={params.get("q") ?? ""}
              onChange={(event) => updateFilter("q", event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
              placeholder="搜索域名或 Unicode 名称"
            />
          </label>
          <label>
            <span className="sr-only">注册商</span>
            <select
              value={params.get("provider") ?? ""}
              onChange={(event) => updateFilter("provider", event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
            >
              <option value="">全部注册商</option>
              {Object.entries(PROVIDER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">状态</span>
            <select
              value={params.get("status") ?? ""}
              onChange={(event) => updateFilter("status", event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
            >
              <option value="">全部状态</option>
              {NORMALIZED_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">到期窗口</span>
            <select
              value={params.get("expiry") ?? ""}
              onChange={(event) => updateFilter("expiry", event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
            >
              {EXPIRY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <p className="text-sm text-slate-500">
            共 <span className="font-semibold text-slate-800">{total.toLocaleString("zh-CN")}</span>{" "}
            个域名
            {items.length > 0
              ? ` · 显示第 ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} 条`
              : ""}
          </p>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              每页
              <select
                value={String(pageSize)}
                onChange={(event) => updatePageSize(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm shadow-sm outline-none focus:border-blue-500"
              >
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              排序
              <select
                value={params.get("sort") ?? "name"}
                onChange={(event) => updateSort(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm shadow-sm outline-none focus:border-blue-500"
              >
                <option value="name">域名</option>
                <option value="expiresAt">到期时间</option>
                <option value="status">状态</option>
                <option value="provider">注册商</option>
                <option value="recent">最近同步</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      {items.length === 0 ? (
        <EmptyState title="没有匹配的域名" description="尝试清除搜索词或放宽状态筛选。" />
      ) : (
        <DomainTable items={items} onSelect={setSelectedId} />
      )}

      {items.length > 0 ? (
        <div className="flex items-center justify-between">
          <p className="text-xs text-slate-400">
            第 {page} / {totalPages} 页
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300"
            >
              上一页
            </button>
            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300"
            >
              下一页
            </button>
          </div>
        </div>
      ) : null}

      <DomainDetailDialog domainId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}
