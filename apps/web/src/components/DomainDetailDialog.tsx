import { useEffect } from "react";
import { useDomainDetail } from "../api/queries";
import { expiryLabel, formatDate } from "../lib/format";
import { ProviderBadge } from "./ProviderBadge";
import { StatusBadge } from "./StatusBadge";

interface DomainDetailDialogProps {
  domainId: string | null;
  onClose: () => void;
}

export function DomainDetailDialog({ domainId, onClose }: DomainDetailDialogProps) {
  const { data: detail, isLoading } = useDomainDetail(domainId);

  useEffect(() => {
    if (!domainId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [domainId, onClose]);

  if (!domainId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center">
      <section
        role="dialog"
        aria-modal="true"
        aria-label="域名详情"
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <ProviderBadge provider={detail?.provider ?? "spaceship"} />
              <StatusBadge status={detail?.statusNorm ?? "unknown"} />
            </div>
            <h2 className="mt-2 break-all text-lg font-semibold text-slate-900">
              {detail?.name ?? "加载中…"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {isLoading || !detail ? (
          <div className="space-y-3 px-5 py-8">
            <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-32 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-64 animate-pulse rounded bg-slate-100" />
          </div>
        ) : (
          <div className="space-y-6 px-5 py-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-slate-500">到期时间</dt>
                <dd
                  className={`mt-1 font-medium ${detail.statusNorm === "expired" ? "text-rose-700" : detail.statusNorm === "expiring" ? "text-amber-700" : "text-slate-900"}`}
                >
                  {expiryLabel(detail.expiresAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">续费时间</dt>
                <dd className="mt-1 font-medium text-slate-900">{formatDate(detail.renewalAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">原始状态</dt>
                <dd className="mt-1 font-medium text-slate-900">{detail.rawStatus}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">生命周期</dt>
                <dd className="mt-1 font-medium text-slate-900">{detail.lifecycle ?? "—"}</dd>
              </div>
            </dl>

            <div>
              <h3 className="text-sm font-semibold text-slate-800">名称服务器</h3>
              {detail.nameservers.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">暂无名称服务器数据。</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {detail.nameservers.map((nameserver) => (
                    <li
                      key={nameserver.host}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <span className="font-mono text-slate-800">{nameserver.host}</span>
                      {nameserver.provider ? (
                        <span className="text-xs text-slate-500">{nameserver.provider}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-xs text-slate-500">自动续费</p>
                <p className="mt-0.5 text-sm font-medium">{detail.autoRenew ? "开启" : "关闭"}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-xs text-slate-500">隐私保护</p>
                <p className="mt-0.5 text-sm font-medium">{detail.privacy ? "开启" : "关闭"}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-xs text-slate-500">转移锁</p>
                <p className="mt-0.5 text-sm font-medium">{detail.locked ? "已锁" : "未锁"}</p>
              </div>
            </div>

            {detail.recentOperations.length > 0 ? (
              <div>
                <h3 className="text-sm font-semibold text-slate-800">最近操作</h3>
                <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detail.recentOperations.map((operation) => (
                    <li
                      key={operation.id}
                      className="flex items-center justify-between px-4 py-2 text-sm"
                    >
                      <span className="font-medium text-slate-800">{operation.action}</span>
                      <span className="text-xs text-slate-500">
                        {formatDate(operation.createdAt)} · {operation.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <details className="rounded-lg border border-slate-200 px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-slate-500">
                原始字段
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-950 p-3 text-xs text-slate-100">
                {JSON.stringify({ flags: detail.flags }, null, 2)}
              </pre>
            </details>
          </div>
        )}
      </section>
    </div>
  );
}
