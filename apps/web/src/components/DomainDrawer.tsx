import { PROVIDER_AUTO_RENEW_KNOWN } from "@domain-dashboard/shared";
import { useEffect, useId, useRef } from "react";
import { useDomain } from "../api/queries.js";
import { formatDateLong, formatDateTime, splitDomain } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";
import { useToast } from "./ToastProvider.js";

export function DomainDrawer({
  domainId,
  onClose,
  onChangeNameservers,
}: {
  domainId: string | null;
  onClose: () => void;
  onChangeNameservers: (id: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const detail = useDomain(domainId);
  const { notify } = useToast();
  const writable = detail.data?.accountMode === "read_write";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (domainId && !dialog.open) dialog.showModal();
    if (!domainId && dialog.open) dialog.close();
  }, [domainId]);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("ok", "已复制", value);
    } catch {
      notify("bad", "复制失败", "请手动选择文本复制。");
    }
  }

  const domain = detail.data;
  const split = domain ? splitDomain(domain.name, domain.tld) : null;

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="drawer-shell">
        <div className="drawer-header">
          <div className="drawer-header-main">
            <div className="drawer-title-row">
              <span className="drawer-title" id={titleId}>
                {split ? split.base : "加载中…"}
                {split ? <span className="domain-tld">{split.suffix}</span> : null}
              </span>
              {domain ? <StatusBadge status={domain.statusNorm} /> : null}
            </div>
            {domain ? (
              <div className="drawer-sub">
                <ProviderBadge provider={domain.provider} />
                <span>·</span>
                {domain.accountLabel}
                <span>{domain.accountMode === "read_write" ? "可写" : "只读"}</span>
              </div>
            ) : null}
          </div>
          <button className="icon-btn" type="button" aria-label="关闭域名详情" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="drawer-body">
          {detail.isPending ? <div className="muted">正在加载域名详情…</div> : null}
          {detail.isError ? (
            <div className="alert alert-danger">
              <Icon name="alertCircle" size={16} />
              <div>域名详情加载失败。关闭后重试。</div>
            </div>
          ) : null}
          {domain ? (
            <>
              {domain.syncError ? (
                <div className="alert alert-warning" style={{ marginBottom: 16 }}>
                  <Icon name="alert" size={16} />
                  <div>
                    <strong>同步提示</strong>
                    <br />
                    {domain.syncError}
                  </div>
                </div>
              ) : null}
              {!writable ? (
                <div className="alert alert-info" style={{ marginBottom: 16 }}>
                  <Icon name="lock" size={16} />
                  <div>
                    <strong>此账号为只读</strong>
                    <br />
                    可以查看域名，但不能通过面板变更名称服务器。
                  </div>
                </div>
              ) : null}
              <section className="drawer-section">
                <div className="drawer-section-title">关键信息</div>
                <dl className="fact-grid">
                  {[
                    ["到期时间", formatDateLong(domain.expiresAt)],
                    ["续费时间", formatDateLong(domain.renewalAt)],
                    [
                      "自动续费",
                      PROVIDER_AUTO_RENEW_KNOWN[domain.provider]
                        ? domain.autoRenew
                          ? "开启"
                          : "关闭"
                        : "—",
                    ],
                    ["转移锁", domain.locked ? "已锁" : "未锁"],
                    ["隐私保护", domain.privacy ? "开启" : "关闭"],
                    ["生命周期", domain.lifecycle ?? "—"],
                    ["原始状态", domain.rawStatus],
                    ["最后检查", formatDateTime(domain.lastSyncedAt)],
                  ].map(([label, value]) => (
                    <div className="fact" key={label}>
                      <dt>{label}</dt>
                      <dd className={label === "原始状态" ? "mono" : undefined}>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">
                  <span>名称服务器</span>
                  <span>{domain.nameservers.length} 条</span>
                </div>
                <div className="ns-list">
                  {domain.nameservers.map((ns) => (
                    <div className="ns-row" key={ns.host}>
                      <code>{ns.host}</code>
                      <button
                        className="icon-btn icon-btn-sm"
                        type="button"
                        aria-label={`复制 ${ns.host}`}
                        onClick={() => void copy(ns.host)}
                      >
                        <Icon name="copy" size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  className="btn-link"
                  type="button"
                  style={{ marginTop: 8 }}
                  disabled={!writable}
                  onClick={() => onChangeNameservers(domain.id)}
                >
                  变更名称服务器
                </button>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">账号</div>
                <div className="account-line">
                  <ProviderBadge provider={domain.provider} />
                  <div className="account-line-copy">
                    <strong>{domain.accountLabel}</strong>
                    <span>
                      {domain.accountMode === "read_write" ? "可写" : "只读"} · {domain.accountId}
                    </span>
                  </div>
                </div>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">最近操作</div>
                {domain.recentOperations.length === 0 ? (
                  <div className="callout">还没有通过本面板变更过这个域名。</div>
                ) : (
                  <div className="ops-list">
                    {domain.recentOperations.map((operation) => (
                      <div className="op-row" key={operation.id}>
                        <strong>名称服务器变更</strong>
                        <span>
                          {
                            {
                              queued: "排队中",
                              running: "执行中",
                              succeeded: "成功",
                              partial: "部分成功",
                              failed: "失败",
                              interrupted: "已中断",
                            }[operation.status]
                          }{" "}
                          · {formatDateLong(operation.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="drawer-section">
                <details className="raw">
                  <summary>原始字段（排障用）</summary>
                  <pre>{JSON.stringify(domain.flags, null, 2)}</pre>
                </details>
              </section>
            </>
          ) : null}
        </div>
        {domain ? (
          <div className="drawer-footer">
            <button
              className="btn btn-primary"
              type="button"
              disabled={!writable}
              onClick={() => onChangeNameservers(domain.id)}
            >
              <Icon name="network" size={15} /> 变更名称服务器
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void copy(domain.name)}
            >
              <Icon name="copy" size={15} /> 复制域名
            </button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
