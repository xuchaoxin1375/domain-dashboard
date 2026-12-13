import type { DomainSummary } from "@domain-dashboard/shared";
import { expiryLabel } from "../lib/format";
import { EmptyState } from "./EmptyState";
import { ProviderBadge } from "./ProviderBadge";
import { StatusBadge } from "./StatusBadge";

interface DomainTableProps {
  items: DomainSummary[];
  onSelect: (id: string) => void;
  loading?: boolean;
}

export function DomainTable({ items, onSelect, loading = false }: DomainTableProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-10 animate-pulse rounded bg-slate-100" />
        <div className="h-10 animate-pulse rounded bg-slate-100" />
        <div className="h-10 animate-pulse rounded bg-slate-100" />
      </div>
    );
  }

  if (items.length === 0) {
    return <EmptyState title="没有匹配的域名" description="调整筛选条件，或清除搜索词后重试。" />;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">域名</th>
            <th className="px-4 py-3">注册商</th>
            <th className="px-4 py-3">账号</th>
            <th className="px-4 py-3">状态</th>
            <th className="px-4 py-3">到期</th>
            <th className="px-4 py-3">NS</th>
            <th className="px-4 py-3">自动续费</th>
            <th className="px-4 py-3">隐私</th>
            <th className="px-4 py-3">锁</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((domain) => (
            <tr
              key={domain.id}
              className="cursor-pointer transition hover:bg-slate-50/70"
              tabIndex={0}
              onClick={() => onSelect(domain.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(domain.id);
                }
              }}
            >
              <td className="px-4 py-3">
                <div className="font-medium text-slate-900">{domain.name}</div>
                {domain.unicodeName && domain.unicodeName !== domain.name ? (
                  <div className="mt-0.5 text-xs text-slate-500">{domain.unicodeName}</div>
                ) : null}
              </td>
              <td className="px-4 py-3">
                <ProviderBadge provider={domain.provider} />
              </td>
              <td
                className="max-w-[180px] truncate px-4 py-3 text-slate-600"
                title={domain.accountLabel ?? domain.accountId}
              >
                {domain.accountLabel ?? domain.accountId}
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={domain.statusNorm} />
              </td>
              <td
                className={`px-4 py-3 text-xs ${domain.statusNorm === "expired" ? "font-medium text-rose-700" : domain.statusNorm === "expiring" ? "font-medium text-amber-700" : "text-slate-600"}`}
              >
                {expiryLabel(domain.expiresAt)}
              </td>
              <td className="px-4 py-3 text-slate-600">{domain.nameservers.length}</td>
              <td className="px-4 py-3">
                <span
                  className={`rounded px-1.5 py-0.5 text-xs ${domain.autoRenew ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {domain.autoRenew ? "开启" : "关闭"}
                </span>
              </td>
              <td className="px-4 py-3">
                <span
                  className={`rounded px-1.5 py-0.5 text-xs ${domain.privacy ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {domain.privacy ? "开启" : "关闭"}
                </span>
              </td>
              <td className="px-4 py-3">
                <span
                  className={`rounded px-1.5 py-0.5 text-xs ${domain.locked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {domain.locked ? "已锁" : "未锁"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
