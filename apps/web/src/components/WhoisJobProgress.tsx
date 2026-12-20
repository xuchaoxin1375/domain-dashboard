import type { WhoisJob } from "@domain-dashboard/shared";
import { useEffect, useState } from "react";
import { formatDateTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";

function elapsedMs(
  startedAt: string | null,
  endedAt: string | null,
  now: number,
  running: boolean,
) {
  if (!startedAt) return 0;
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return 0;
  const end = running ? now : endedAt ? Date.parse(endedAt) : now;
  const safeEnd = Number.isNaN(end) ? now : end;
  return Math.max(0, safeEnd - start);
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${minutes} 分钟` : `${minutes} 分 ${seconds} 秒`;
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

export function WhoisJobProgress({ job }: { job: WhoisJob }) {
  const running = job.status === "running";
  const now = useNow(running);
  const start = job.startedAt ?? job.createdAt;
  const totalElapsed = elapsedMs(start, job.finishedAt, now, running);
  const percent =
    job.summary.total === 0 ? 0 : Math.round((job.summary.completed / job.summary.total) * 100);
  const runningItems = job.items
    .map((item, position) => ({ item, position }))
    .filter(({ item }) => item.status === "running")
    .sort((left, right) => {
      const leftTime = left.item.startedAt
        ? Date.parse(left.item.startedAt)
        : Number.POSITIVE_INFINITY;
      const rightTime = right.item.startedAt
        ? Date.parse(right.item.startedAt)
        : Number.POSITIVE_INFINITY;
      return leftTime === rightTime ? left.position - right.position : leftTime - rightTime;
    })
    .map(({ item }) => item);
  const idleSlots = Math.max(0, job.concurrency - runningItems.length);
  const title =
    job.status === "running"
      ? "正在查询注册局数据"
      : job.status === "interrupted"
        ? "注册局查询已中断"
        : "注册局查询完成";

  return (
    <div className="callout">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Icon
            name={running ? "loader" : job.status === "interrupted" ? "alert" : "checkCircle"}
            size={15}
            className={running ? "spin" : undefined}
          />
          <strong>{title}</strong>
          <span className="subtle">
            已完成 {job.summary.completed} / {job.summary.total}
          </span>
        </div>
        <span className="subtle">创建于 {formatDateTime(job.createdAt)}</span>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-label="注册局查询进度"
        aria-valuemin={0}
        aria-valuemax={job.summary.total}
        aria-valuenow={job.summary.completed}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="progress-meta">
        <span>
          已注册 {job.summary.registered} · 未注册 {job.summary.notRegistered} · 超时{" "}
          {job.summary.timeout} · 失败 {job.summary.failed} · 无效 {job.summary.invalid}
          {job.summary.cached > 0 ? ` · 缓存命中 ${job.summary.cached}` : ""}
        </span>
        <span>
          {running
            ? `已完成 ${job.summary.completed} / ${job.summary.total} · 已用时 ${formatElapsed(totalElapsed)}`
            : job.finishedAt
              ? `${job.status === "interrupted" ? "中断于" : "完成于"} ${formatDateTime(job.finishedAt)} · 总耗时 ${formatElapsed(totalElapsed)}`
              : ""}
        </span>
      </div>

      <section className="whois-concurrency" aria-label="并行查询并发状态">
        <div className="whois-concurrency-head">
          <strong>并发状态</strong>
          <span className="subtle">
            {running
              ? "每秒同步服务端快照；已完成/排队数量与当前槽位来自任务项状态。"
              : "任务结束后保留本次并发上限与总耗时。"}
          </span>
        </div>
        <div className="whois-concurrency-metrics">
          <span className="kind-badge">并发上限 {job.concurrency}</span>
          {running ? (
            <>
              <span className="kind-badge">
                运行中 {job.summary.running} / {job.concurrency}
              </span>
              <span className="kind-badge">排队 {job.summary.queued}</span>
              <span className="kind-badge">空闲槽位 {idleSlots}</span>
            </>
          ) : (
            <>
              <span className="kind-badge">运行中 0 / {job.concurrency}</span>
              <span className="kind-badge">排队 0</span>
              <span className="kind-badge">总耗时 {formatElapsed(totalElapsed)}</span>
            </>
          )}
        </div>
        {running ? (
          <div className="whois-concurrency-slots">
            {runningItems.length > 0 ? (
              runningItems.map((item, index) => (
                <div className="whois-slot" key={`${item.domain}-${item.startedAt ?? ""}`}>
                  <span className="whois-slot-index">槽位 {index + 1}</span>
                  <span className="domain-name" title={item.domain}>
                    {item.domain}
                  </span>
                  <span
                    className="whois-slot-time"
                    title={item.startedAt ? `开始于 ${formatDateTime(item.startedAt)}` : undefined}
                  >
                    {item.startedAt
                      ? formatElapsed(elapsedMs(item.startedAt, null, now, true))
                      : "—"}
                  </span>
                </div>
              ))
            ) : (
              <span className="subtle">正在调度下一个域名…</span>
            )}
            {runningItems.length > 0 && idleSlots > 0 ? (
              <span className="subtle">空闲槽位 {idleSlots}</span>
            ) : null}
          </div>
        ) : job.status === "interrupted" ? (
          <p className="field-help" style={{ marginTop: 8 }}>
            服务重启导致任务中断，未完成项已标记为失败并保留原因；已完成结果仍可查看与导出。
          </p>
        ) : null}
      </section>
    </div>
  );
}
