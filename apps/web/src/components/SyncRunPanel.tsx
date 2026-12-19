import {
  PROVIDER_LABELS,
  type SyncRun,
  type SyncRunItem,
  type SyncRunLane,
} from "@domain-dashboard/shared";
import { useEffect, useMemo, useState } from "react";
import { formatDateTime, formatDuration, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import {
  completedItemCount,
  countSyncRunDetailItems,
  filterSyncRunDetailItems,
  SYNC_RUN_DETAIL_FILTER_LABELS,
  SYNC_RUN_DETAIL_FILTERS,
  type SyncRunDetailFilter,
  syncItemShortLabel,
  syncProgressLabel,
  syncSkipBreakdown,
  syncSkipReasonLabel,
} from "../lib/sync-runs.js";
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

function itemElapsedMs(item: SyncRunItem, now: number): number | null {
  if (!item.startedAt) return null;
  const start = Date.parse(item.startedAt);
  if (Number.isNaN(start)) return null;
  const end = item.finishedAt ? Date.parse(item.finishedAt) : now;
  return Math.max(0, end - start);
}

function StatsChips({ item }: { item: SyncRunItem }) {
  const parts: string[] = [];
  if (item.stats.pages > 0) parts.push(`列表 ${item.stats.pages} 页`);
  if (item.stats.detailTargets > 0) {
    parts.push(`详情 ${item.stats.detailRequests}/${item.stats.detailTargets}`);
  }
  if (item.stats.detailFailures > 0) parts.push(`详情失败 ${item.stats.detailFailures}`);
  if (item.stats.listOnly > 0) parts.push(`仅列表 ${item.stats.listOnly}`);
  if (parts.length === 0) return null;
  return (
    <div className="sync-stat-chips">
      {parts.map((part) => (
        <span key={part}>{part}</span>
      ))}
    </div>
  );
}

function EventList({ item }: { item: SyncRunItem }) {
  if (item.events.length === 0) return null;
  return (
    <ul className="sync-event-list" aria-label={`${item.accountLabel} 执行事件`}>
      {item.events.map((event) => (
        <li key={`${event.at}-${event.message}`} className={`is-${event.level}`}>
          <time dateTime={event.at}>
            {new Date(event.at).toLocaleTimeString("zh-CN", { hour12: false })}
          </time>
          <span>{event.message}</span>
        </li>
      ))}
    </ul>
  );
}

function AccountDetail({ item, now }: { item: SyncRunItem; now: number }) {
  const duration = itemElapsedMs(item, now);
  const rows: Array<[string, string]> = [];
  if (item.status === "skipped") {
    rows.push(["跳过原因", syncSkipReasonLabel(item.skipReason)]);
  }
  if (item.error) rows.push(["失败原因", item.error]);
  rows.push(
    [
      "上次同步",
      item.lastListSyncAt
        ? `${relativeTime(item.lastListSyncAt)}（${formatDateTime(item.lastListSyncAt)}）`
        : "从未同步",
    ],
    ["开始时间", item.startedAt ? formatDateTime(item.startedAt) : "—"],
    ["耗时", duration !== null ? formatDuration(duration) : "—"],
    ["域名数", item.domainCount !== null ? item.domainCount.toLocaleString("zh-CN") : "—"],
    ["移除陈旧", item.removed !== null ? item.removed.toLocaleString("zh-CN") : "—"],
    [
      "列表请求",
      item.stats.listRequests > 0 ? `${item.stats.pages} 页 / ${item.stats.listRequests} 次` : "—",
    ],
    [
      "详情请求",
      item.stats.detailTargets > 0
        ? `${item.stats.detailRequests}/${item.stats.detailTargets}${item.stats.detailFailures > 0 ? `，失败 ${item.stats.detailFailures}` : ""}`
        : "—",
    ],
    ["仅列表", item.stats.listOnly > 0 ? item.stats.listOnly.toLocaleString("zh-CN") : "—"],
  );
  return (
    <div className="sync-account-detail">
      <dl className="sync-detail-grid">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <EventList item={item} />
    </div>
  );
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
          <EventList item={item} />
        </li>
      ))}
    </ul>
  );
}

function PolicyNote({ run }: { run: SyncRun }) {
  if (run.force) {
    return (
      <p className="sync-policy-note">本次为强制同步：已忽略手动跳过、认证失败阻断与新鲜度阈值。</p>
    );
  }
  return (
    <p className="sync-policy-note">
      本次同步会跳过手动跳过与认证失败阻断的账号
      {run.skipFreshMinutes > 0
        ? `；最近 ${run.skipFreshMinutes} 分钟内已同步的账号同样跳过。`
        : "。"}
    </p>
  );
}

function ActiveLane({ lane, items }: { lane: SyncRunLane; items: SyncRunItem[] }) {
  const running = items.filter(
    (item) => item.provider === lane.provider && item.status === "running",
  );
  return (
    <section className="sync-lane" aria-label={`${PROVIDER_LABELS[lane.provider]} 同步队列`}>
      <div className="sync-lane-head">
        <ProviderBadge provider={lane.provider} />
        <strong>{PROVIDER_LABELS[lane.provider]}</strong>
        <span className="sync-lane-policy">{lane.concurrency} 并发</span>
        <span className="sync-lane-counts">
          运行 {lane.running}
          {lane.queued > 0 ? ` · 等待 ${lane.queued}` : ""}
          {lane.succeeded > 0 ? ` · 完成 ${lane.succeeded}` : ""}
          {lane.skipped > 0 ? ` · 跳过 ${lane.skipped}` : ""}
        </span>
      </div>
      {running.length > 0 ? (
        <ul
          className="sync-running-list"
          aria-label={`${PROVIDER_LABELS[lane.provider]} 正在同步的账号`}
        >
          {running.map((item) => (
            <li key={item.accountId} className="sync-running-item">
              <div className="sync-running-head">
                <strong>{item.accountLabel}</strong>
                <span className="sync-running-phase">{syncProgressLabel(item.progress)}</span>
              </div>
              {item.progress?.detail ? (
                <div className="sync-running-detail">{item.progress.detail}</div>
              ) : null}
              {item.progress?.current ? (
                <div className="sync-current-domain mono" title={item.progress.current}>
                  当前：{item.progress.current}
                </div>
              ) : null}
              <StatsChips item={item} />
            </li>
          ))}
        </ul>
      ) : lane.queued > 0 ? (
        <p className="sync-lane-waiting">等待可用并发槽位…</p>
      ) : null}
    </section>
  );
}

function LaneSummary({ run }: { run: SyncRun }) {
  if (run.lanes.length === 0) return null;
  return (
    <ul className="sync-lane-summary" aria-label="按注册商同步结果">
      {run.lanes.map((lane) => {
        const parts = [`成功 ${lane.succeeded}`];
        if (lane.failed > 0) parts.push(`失败 ${lane.failed}`);
        if (lane.skipped > 0) parts.push(`跳过 ${lane.skipped}`);
        if (lane.cancelled > 0) parts.push(`取消 ${lane.cancelled}`);
        return (
          <li key={lane.provider}>
            <ProviderBadge provider={lane.provider} />
            <strong>{PROVIDER_LABELS[lane.provider]}</strong>
            <span className="sync-lane-policy">{lane.concurrency} 并发</span>
            <span className="sync-lane-counts">
              {parts.join(" · ")} / 共 {lane.total}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function AllAccounts({ run, now }: { run: SyncRun; now: number }) {
  const [detailState, setDetailState] = useState<{
    runId: string;
    query: string;
    filter: SyncRunDetailFilter;
  }>({ runId: run.id, query: "", filter: "all" });
  const query = detailState.runId === run.id ? detailState.query : "";
  const filter = detailState.runId === run.id ? detailState.filter : "all";
  const setQuery = (value: string) => setDetailState({ runId: run.id, query: value, filter });
  const setFilter = (value: SyncRunDetailFilter) =>
    setDetailState({ runId: run.id, query, filter: value });
  const counts = useMemo(() => countSyncRunDetailItems(run.items), [run.items]);
  const filteredItems = useMemo(
    () => filterSyncRunDetailItems(run.items, filter, query),
    [run.items, filter, query],
  );
  const filterActive = filter !== "all" || query.trim() !== "";
  function clearFilters() {
    setDetailState({ runId: run.id, query: "", filter: "all" });
  }
  return (
    <details className="sync-all-details">
      <summary>查看全部 {run.summary.total} 个账号与执行明细</summary>
      <div className="toolbar" style={{ marginTop: 8 }}>
        <label className="search-field" style={{ width: 240, flexBasis: 240 }}>
          <span className="sr-only">搜索同步明细账号</span>
          <Icon name="search" size={15} />
          <input
            type="search"
            placeholder="搜索账号标签、ID 或注册商"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button
              className="search-clear"
              type="button"
              aria-label="清除明细搜索"
              onClick={() => setQuery("")}
            >
              <Icon name="x" size={14} />
            </button>
          ) : null}
        </label>
        <label className="sr-only" htmlFor={`sync-detail-filter-${run.id}`}>
          按执行状态筛选同步明细
        </label>
        <select
          id={`sync-detail-filter-${run.id}`}
          className="select"
          value={filter}
          onChange={(event) => setFilter(event.target.value as SyncRunDetailFilter)}
        >
          {SYNC_RUN_DETAIL_FILTERS.map((value) => (
            <option key={value} value={value}>
              {SYNC_RUN_DETAIL_FILTER_LABELS[value]}（{counts[value]}）
            </option>
          ))}
        </select>
        <span className="toolbar-count" role="status" aria-live="polite">
          显示 {filteredItems.length} / {run.items.length} 个账号
        </span>
        {filterActive ? (
          <button className="btn btn-secondary btn-sm" type="button" onClick={clearFilters}>
            <Icon name="x" size={12} /> 清除筛选
          </button>
        ) : null}
      </div>
      {filteredItems.length === 0 ? (
        <p className="field-help" role="status" style={{ marginTop: 8 }}>
          没有符合筛选的账号。{" "}
          <button className="btn-link" type="button" onClick={clearFilters}>
            清除筛选
          </button>
        </p>
      ) : (
        <ul className="sync-account-list">
          {filteredItems.map((item) => (
            <li key={item.accountId} className={`sync-account-row is-${item.status}`}>
              <details className="sync-account-expand">
                <summary>
                  <span className="sync-account-name">
                    <ProviderBadge provider={item.provider} />
                    <span>{item.accountLabel}</span>
                  </span>
                  <span className="sync-account-state">{syncItemShortLabel(item)}</span>
                </summary>
                <AccountDetail item={item} now={now} />
              </details>
            </li>
          ))}
        </ul>
      )}
    </details>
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

  if (active) {
    const processed = completedItemCount(run);
    const percent =
      run.summary.total > 0 ? Math.min(100, Math.round((processed / run.summary.total) * 100)) : 0;
    const activeLanes = run.lanes.filter((lane) => lane.running > 0 || lane.queued > 0);
    return (
      <section className="sync-panel is-active" aria-label="账号同步进度">
        <div className="sync-panel-head">
          <div className="sync-panel-title">
            <span className="sync-icon active">
              <Icon name="loader" size={16} className="spin" />
            </span>
            <div>
              <strong>{run.force ? "正在强制同步账号数据" : "正在同步账号数据"}</strong>
              <p role="status" aria-live="polite">
                已完成 {processed}/{run.summary.total} 个账号 · 成功 {run.summary.succeeded} · 失败{" "}
                {run.summary.failed}
                {run.summary.skipped > 0 ? ` · 跳过 ${run.summary.skipped}` : ""}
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
        <PolicyNote run={run} />
        {activeLanes.length > 0 ? (
          <div className="sync-lanes">
            {activeLanes.map((lane) => (
              <ActiveLane key={lane.provider} lane={lane} items={run.items} />
            ))}
          </div>
        ) : (
          <p className="sync-lane-waiting">正在收尾…</p>
        )}
        <FailedItems items={failedItems} />
        <AllAccounts run={run} now={now} />
      </section>
    );
  }

  const allSkipped = run.summary.skipped === run.summary.total && run.summary.total > 0;
  const tone = allSkipped
    ? "info"
    : run.status === "completed"
      ? "ok"
      : run.status === "partial" || run.status === "failed"
        ? "bad"
        : "info";
  const actionLabel = run.force ? "强制同步" : "同步";
  const title = allSkipped
    ? "全部账号已跳过"
    : run.status === "completed"
      ? `${actionLabel}完成`
      : run.status === "partial"
        ? `${actionLabel}部分完成`
        : run.status === "failed"
          ? `${actionLabel}失败`
          : `${actionLabel}已取消`;
  const domainTotal = run.items.reduce(
    (sum, item) => sum + (item.status === "succeeded" ? (item.domainCount ?? 0) : 0),
    0,
  );
  const removedTotal = run.items.reduce(
    (sum, item) => sum + (item.status === "succeeded" ? (item.removed ?? 0) : 0),
    0,
  );
  const skippedText = syncSkipBreakdown(run);
  const detailParts = [
    `成功 ${run.summary.succeeded}`,
    run.summary.failed > 0 ? `失败 ${run.summary.failed}` : null,
    run.summary.cancelled > 0 ? `已取消 ${run.summary.cancelled}` : null,
    run.summary.skipped > 0 ? `跳过 ${run.summary.skipped}` : null,
    `共 ${run.summary.total} 个账号`,
    run.summary.succeeded > 0 ? `成功账号刷新 ${domainTotal.toLocaleString("zh-CN")} 个域名` : null,
    run.summary.succeeded > 0 && removedTotal > 0
      ? `移除 ${removedTotal.toLocaleString("zh-CN")} 个陈旧记录`
      : null,
    `耗时 ${formatDuration(elapsed)}`,
  ].filter(Boolean);
  const forceable = run.items.filter(
    (item) => item.status === "skipped" && item.skipReason !== "paused",
  );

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
            {skippedText ? <p className="sync-skip-breakdown">{skippedText}</p> : null}
          </div>
        </div>
        <div className="sync-panel-actions">
          {forceable.length > 0 ? (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={starting}
              title="忽略时间阈值与认证阻断，强制刷新这些账号"
              onClick={() =>
                void start({ accountIds: forceable.map((item) => item.accountId), force: true })
              }
            >
              <Icon name="refresh" size={13} /> 刷新跳过项（{forceable.length}）
            </button>
          ) : null}
          {failedItems.length > 0 ? (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={starting}
              onClick={() =>
                void start({ accountIds: failedItems.map((item) => item.accountId), force: true })
              }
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
      <PolicyNote run={run} />
      <LaneSummary run={run} />
      <FailedItems items={failedItems} />
      <AllAccounts run={run} now={now} />
    </section>
  );
}
