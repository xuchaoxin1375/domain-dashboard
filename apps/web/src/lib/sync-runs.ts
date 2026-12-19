import {
  PROVIDER_LABELS,
  type SyncProgress,
  type SyncRun,
  type SyncRunItem,
  type SyncRunSkipReason,
} from "@domain-dashboard/shared";

export function isSyncRunActive(run: SyncRun | null | undefined): run is SyncRun {
  return run?.status === "running";
}

export function completedItemCount(run: SyncRun): number {
  return run.summary.succeeded + run.summary.failed + run.summary.cancelled + run.summary.skipped;
}

export function syncSkipReasonLabel(reason: SyncRunSkipReason | null): string {
  if (reason === "paused") return "手动跳过";
  if (reason === "auth_blocked") return "认证失败自动跳过";
  if (reason === "fresh") return "近期已同步";
  return "已跳过";
}

export function syncSkipBreakdown(run: SyncRun): string {
  const counts = { paused: 0, auth_blocked: 0, fresh: 0 };
  for (const item of run.items) {
    if (item.status !== "skipped" || !item.skipReason) continue;
    counts[item.skipReason] += 1;
  }
  const parts = [
    counts.paused > 0 ? `${counts.paused} 个手动跳过` : null,
    counts.auth_blocked > 0 ? `${counts.auth_blocked} 个认证失败自动跳过` : null,
    counts.fresh > 0 ? `${counts.fresh} 个近期已同步` : null,
  ].filter(Boolean);
  return parts.length > 0 ? `跳过：${parts.join("，")}` : "";
}

export function syncProgressLabel(progress: SyncProgress | null): string {
  if (!progress) return "准备同步";
  if (progress.phase === "listing") {
    return progress.total !== null
      ? `获取域名列表 ${progress.processed}/${progress.total}`
      : `获取域名列表 · 已获取 ${progress.processed}`;
  }
  if (progress.phase === "details") {
    return progress.total !== null
      ? `读取域名详情 ${progress.processed}/${progress.total}`
      : "读取域名详情";
  }
  return progress.total !== null
    ? `写入本地数据 ${progress.processed}/${progress.total}`
    : "写入本地数据";
}

export function syncItemPhaseLabel(item: SyncRunItem): string {
  if (item.status === "queued") return "排队等待";
  if (item.status === "cancelled") return "已取消";
  if (item.status === "failed") return "同步失败";
  if (item.status === "skipped") return `已跳过 · ${syncSkipReasonLabel(item.skipReason)}`;
  if (item.status === "succeeded") {
    return item.domainCount !== null
      ? `完成 · ${item.domainCount.toLocaleString("zh-CN")} 个域名`
      : "完成";
  }
  return item.progress?.detail ?? syncProgressLabel(item.progress);
}

export const SYNC_RUN_DETAIL_FILTERS = [
  "all",
  "failed",
  "skipped",
  "succeeded",
  "cancelled",
  "active",
] as const;
export type SyncRunDetailFilter = (typeof SYNC_RUN_DETAIL_FILTERS)[number];

export const SYNC_RUN_DETAIL_FILTER_LABELS: Record<SyncRunDetailFilter, string> = {
  all: "全部",
  failed: "失败",
  skipped: "跳过",
  succeeded: "成功",
  cancelled: "已取消",
  active: "等待或进行中",
};

export function syncRunDetailCategory(item: SyncRunItem): Exclude<SyncRunDetailFilter, "all"> {
  if (item.status === "queued" || item.status === "running") return "active";
  return item.status;
}

export function countSyncRunDetailItems(
  items: readonly SyncRunItem[],
): Record<SyncRunDetailFilter, number> {
  const counts: Record<SyncRunDetailFilter, number> = {
    all: items.length,
    failed: 0,
    skipped: 0,
    succeeded: 0,
    cancelled: 0,
    active: 0,
  };
  for (const item of items) counts[syncRunDetailCategory(item)] += 1;
  return counts;
}

export function filterSyncRunDetailItems(
  items: readonly SyncRunItem[],
  filter: SyncRunDetailFilter,
  query: string,
): SyncRunItem[] {
  const needle = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter !== "all" && syncRunDetailCategory(item) !== filter) return false;
    if (!needle) return true;
    return [item.accountLabel, item.accountId, item.provider, PROVIDER_LABELS[item.provider]]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
}

export function syncItemShortLabel(item: SyncRunItem): string {
  if (item.status === "queued") return "排队中";
  if (item.status === "running") {
    const progress = item.progress;
    if (progress?.total !== null && progress?.total !== undefined) {
      return `同步中 ${progress.processed}/${progress.total}`;
    }
    return "同步中";
  }
  if (item.status === "failed") return "失败";
  if (item.status === "cancelled") return "已取消";
  if (item.status === "skipped") return "跳过";
  return "已完成";
}
