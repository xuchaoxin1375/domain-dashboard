import type { SyncRun, SyncRunItem } from "@domain-dashboard/shared";
import { useEffect, useState } from "react";
import { formatDuration } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { completedItemCount, syncItemPhaseLabel, syncProgressLabel } from "../lib/sync-runs.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useSyncRunContext } from "./SyncRunProvider.js";

function useTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function elapsedMs(run: SyncRun, now: number): number {
  const start = Date.parse(run.startedAt ?? run.createdAt);
  const end = run.finishedAt ? Date.parse(run.finishedAt) : now;
  return Math.max(0, end - start);
}

function FailedItems({ items }: { items: SyncRunItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="sync-failed-list" aria-label="同步失败账号">
      {items.map((item) => (
        <li key={item.accountId}>
          <div className="sync-failed-head">
            <ProviderBadge provider={item.provider} />
            <strong>{item.accountLabel}</strong>
            <span className="sync-failed-tag">失败</span>
          </div>
          <p>{item.error ?? "同步失败，请稍后重试。"}</p>
        </li>
      ))}
    </ul>
  );
}

export function SyncRunPanel() {
  const { run, cancelling, start, cancel, dismiss, dismissedRunId, starting } = useSyncRunContext();
  const active = run?.status === "running";
  const now = useTick(Boolean(active));
  if (!run) return null;
  if (!active && dismissedRunId === run.id) return null;

  const elapsed = elapsedMs(run, now);
  const failedItems = run.items.filter((item) => item.status === "failed");
  const allAccounts = (
    <details className="sync-all-details">
      <summary>查看全部 {run.summary.total} 个账号</summary>
      <ul className="sync-account-list">
        {run.items.map((item) => (
          <li key={item.accountId} className={`sync-account-row is-${item.status}`}>
            <span className="sync-account-name">
              <ProviderBadge provider={item.provider} />
              <span>{item.accountLabel}</span>
            </span>
            <span className="sync-account-state">{syncItemPhaseLabel(item)}</span>
          </li>
        ))}
      </ul>
    </details>
  );

  if (active) {
    const processed = completedItemCount(run);
    const percent =
      run.summary.total > 0 ? Math.min(100, Math.round((processed / run.summary.total) * 100)) : 0;
    const runningItems = run.items.filter((item) => item.status === "running");
    return (
      <section className="sync-panel is-active" aria-label="账号同步进度">
        <div className="sync-panel-head">
          <div className="sync-panel-title">
            <span className="sync-icon active">
              <Icon name="loader" size={16} className="spin" />
            </span>
            <div>
              <strong>正在同步账号数据</strong>
              <p role="status" aria-live="polite">
                已完成 {processed}/{run.summary.total} 个账号 · 成功 {run.summary.succeeded} · 失败{" "}
                {run.summary.failed}
                {run.summary.running > 0 ? ` · 进行中 ${run.summary.running}` : ""}
                {run.summary.queued > 0 ? ` · 等待 ${run.summary.queued}` : ""}
              </p>
            </div>
          </div>
          <div className="sync-panel-actions">
            <span className="sync-elapsed">已用 {formatDuration(elapsed)}</span>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={run.cancelRequested || cancelling}
              onClick={() => void cancel()}
            >
              {run.cancelRequested || cancelling ? (
                <>
                  <Icon name="loader" size={13} className="spin" /> 正在取消…
                </>
              ) : (
                <>
                  <Icon name="x" size={13} /> 取消同步
                </>
              )}
            </button>
          </div>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="账号同步进度"
          aria-valuemin={0}
          aria-valuemax={run.summary.total}
          aria-valuenow={processed}
          aria-valuetext={`已完成 ${processed}/${run.summary.total} 个账号`}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        {runningItems.length > 0 ? (
          <ul className="sync-running-list" aria-label="正在同步的账号">
            {runningItems.map((item) => (
              <li key={item.accountId} className="sync-running-item">
                <div className="sync-running-head">
                  <ProviderBadge provider={item.provider} />
                  <strong>{item.accountLabel}</strong>
                  <span className="sync-running-phase">{syncProgressLabel(item.progress)}</span>
                </div>
                {item.progress?.current ? (
                  <div className="sync-current-domain mono" title={item.progress.current}>
                    当前：{item.progress.current}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <FailedItems items={failedItems} />
        {allAccounts}
      </section>
    );
  }

  const tone =
    run.status === "completed"
      ? "ok"
      : run.status === "partial" || run.status === "failed"
        ? "bad"
        : "info";
  const title =
    run.status === "completed"
      ? "同步完成"
      : run.status === "partial"
        ? "同步部分完成"
        : run.status === "failed"
          ? "同步失败"
          : "同步已取消";
  const domainTotal = run.items.reduce(
    (sum, item) => sum + (item.status === "succeeded" ? (item.domainCount ?? 0) : 0),
    0,
  );
  const removedTotal = run.items.reduce(
    (sum, item) => sum + (item.status === "succeeded" ? (item.removed ?? 0) : 0),
    0,
  );
  const detailParts = [
    `成功 ${run.summary.succeeded}`,
    run.summary.failed > 0 ? `失败 ${run.summary.failed}` : null,
    run.summary.cancelled > 0 ? `已取消 ${run.summary.cancelled}` : null,
    `共 ${run.summary.total} 个账号`,
    run.summary.succeeded > 0 ? `成功账号刷新 ${domainTotal.toLocaleString("zh-CN")} 个域名` : null,
    run.summary.succeeded > 0 && removedTotal > 0
      ? `移除 ${removedTotal.toLocaleString("zh-CN")} 个陈旧记录`
      : null,
    `耗时 ${formatDuration(elapsed)}`,
  ].filter(Boolean);

  return (
    <section className={`sync-panel is-${tone}`} aria-label="同步结果">
      <div className="sync-panel-head">
        <div className="sync-panel-title">
          <span className={`sync-icon ${tone}`}>
            <Icon
              name={tone === "ok" ? "checkCircle" : tone === "bad" ? "alertCircle" : "info"}
              size={17}
            />
          </span>
          <div>
            <strong>{title}</strong>
            <p role="status" aria-live="polite">
              {detailParts.join(" · ")}
            </p>
          </div>
        </div>
        <div className="sync-panel-actions">
          {failedItems.length > 0 ? (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={starting}
              onClick={() => void start(failedItems.map((item) => item.accountId))}
            >
              <Icon name="refresh" size={13} /> 重试失败项（{failedItems.length}）
            </button>
          ) : null}
          <button
            className="icon-btn icon-btn-sm"
            type="button"
            aria-label="关闭同步结果"
            title="关闭同步结果"
            onClick={dismiss}
          >
            <Icon name="x" size={15} />
          </button>
        </div>
      </div>
      <FailedItems items={failedItems} />
      {allAccounts}
    </section>
  );
}
