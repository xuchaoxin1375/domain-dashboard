import type { SyncProgress, SyncRun, SyncRunItem } from "@domain-dashboard/shared";

export function isSyncRunActive(run: SyncRun | null | undefined): run is SyncRun {
  return run?.status === "running";
}

export function completedItemCount(run: SyncRun): number {
  return run.summary.succeeded + run.summary.failed + run.summary.cancelled;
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
  if (item.status === "succeeded") {
    return item.domainCount !== null
      ? `完成 · ${item.domainCount.toLocaleString("zh-CN")} 个域名`
      : "完成";
  }
  return syncProgressLabel(item.progress);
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
  return "已完成";
}
