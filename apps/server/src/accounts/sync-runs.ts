import { randomUUID } from "node:crypto";
import type {
  ProviderId,
  SyncRun,
  SyncRunCreateRequest,
  SyncRunEventLevel,
  SyncRunItem,
  SyncRunItemStats,
  SyncRunLane,
  SyncRunSkipReason,
  SyncRunSummary,
} from "@domain-dashboard/shared";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { syncAccountDomains } from "../domains/sync.js";
import { HttpError } from "../http/errors.js";
import type { ProviderSyncProgress } from "../providers/types.js";
import { isSyncAbortError } from "../providers/types.js";
import { readSettings } from "../settings/service.js";
import { type AccountRow, getAccountRow, listAccountRows } from "./repository.js";

const MAX_CONCURRENT_ACCOUNTS = 24;
const PROVIDER_CONCURRENCY: Partial<Record<ProviderId, number>> = {
  spaceship: 3,
  hostinger: 1,
  openprovider: 4,
  namesilo: 1,
  wix: 1,
  ultahost: 8,
  dynadot: 3,
};
const MAX_RETAINED_RUNS = 20;
const MAX_ITEM_EVENTS = 12;

interface RunState {
  id: string;
  status: SyncRun["status"];
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  cancelRequested: boolean;
  force: boolean;
  skipFreshMinutes: number;
  items: SyncRunItem[];
  controller: AbortController;
  completion: Promise<void> | null;
}

interface ProviderLane {
  items: SyncRunItem[];
  active: number;
  concurrency: number;
}

function providerConcurrency(provider: ProviderId): number {
  return PROVIDER_CONCURRENCY[provider] ?? 1;
}

function emptyStats(): SyncRunItemStats {
  return {
    pages: 0,
    listRequests: 0,
    detailRequests: 0,
    detailTargets: 0,
    detailFailures: 0,
    listOnly: 0,
  };
}

function ageLabel(ageMs: number): string {
  const minutes = Math.max(0, Math.floor(ageMs / 60_000));
  if (minutes < 1) return "不足 1 分钟前";
  if (minutes < 60) return `${minutes} 分钟前`;
  return `${Math.floor(minutes / 60)} 小时前`;
}

function fullRefreshSkip(
  row: AccountRow,
  skipFreshMinutes: number,
  nowMs: number,
): { reason: SyncRunSkipReason; message: string } | null {
  if (row.syncPaused) {
    return {
      reason: "paused",
      message: "已勾选“跳过全量刷新”，本次跳过。",
    };
  }
  if (row.lastErrorCode === "PROVIDER_AUTH") {
    const detail = row.lastErrorMessage ? ` 原因：${row.lastErrorMessage}` : "";
    return {
      reason: "auth_blocked",
      message: `上次同步认证失败（401/403），已自动跳过。更新凭据、取消“跳过全量”或单账号同步后可恢复。${detail}`,
    };
  }
  if (
    skipFreshMinutes > 0 &&
    row.status !== "error" &&
    row.lastListSyncAt &&
    nowMs - row.lastListSyncAt.getTime() < skipFreshMinutes * 60_000
  ) {
    return {
      reason: "fresh",
      message: `上次同步 ${ageLabel(nowMs - row.lastListSyncAt.getTime())}，在 ${skipFreshMinutes} 分钟阈值内，跳过本次同步。`,
    };
  }
  return null;
}

function pushEvent(item: SyncRunItem, level: SyncRunEventLevel, message: string): void {
  item.events.push({ at: new Date().toISOString(), level, message });
  if (item.events.length > MAX_ITEM_EVENTS) {
    item.events.splice(0, item.events.length - MAX_ITEM_EVENTS);
  }
}

function summarize(items: SyncRunItem[]): SyncRunSummary {
  const summary: SyncRunSummary = {
    total: items.length,
    queued: 0,
    running: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
    skipped: 0,
  };
  for (const item of items) summary[item.status] += 1;
  return summary;
}

function summarizeLanes(items: SyncRunItem[]): SyncRunLane[] {
  const lanes = new Map<ProviderId, SyncRunLane>();
  for (const item of items) {
    let lane = lanes.get(item.provider);
    if (!lane) {
      lane = {
        provider: item.provider,
        concurrency: providerConcurrency(item.provider),
        total: 0,
        queued: 0,
        running: 0,
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        skipped: 0,
      };
      lanes.set(item.provider, lane);
    }
    lane.total += 1;
    lane[item.status] += 1;
  }
  return [...lanes.values()];
}

function snapshot(run: RunState): SyncRun {
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    cancelRequested: run.cancelRequested,
    force: run.force,
    skipFreshMinutes: run.skipFreshMinutes,
    summary: summarize(run.items),
    lanes: summarizeLanes(run.items),
    items: run.items.map((item) => ({
      ...item,
      progress: item.progress
        ? {
            phase: item.progress.phase,
            processed: item.progress.processed,
            total: item.progress.total,
            current: item.progress.current,
            detail: item.progress.detail,
          }
        : null,
      stats: { ...item.stats },
      events: item.events.map((event) => ({ ...event })),
    })),
  };
}

export interface SyncRunManagerOptions {
  onError?: (error: unknown, runId: string) => void;
}

export class SyncRunManager {
  private readonly runs = new Map<string, RunState>();
  private currentRunId: string | null = null;

  constructor(
    private readonly database: AppDatabase,
    private readonly config: AppConfig,
    private readonly options: SyncRunManagerOptions = {},
  ) {}

  current(): SyncRun | null {
    const run = this.currentRunId ? this.runs.get(this.currentRunId) : undefined;
    return run ? snapshot(run) : null;
  }

  get(id: string): SyncRun | null {
    const run = this.runs.get(id);
    return run ? snapshot(run) : null;
  }

  isAccountActive(accountId: string): boolean {
    const run = this.currentRunId ? this.runs.get(this.currentRunId) : undefined;
    if (run?.status !== "running") return false;
    return run.items.some(
      (item) =>
        item.accountId === accountId && (item.status === "queued" || item.status === "running"),
    );
  }

  hasRunningRun(): boolean {
    const run = this.currentRunId ? this.runs.get(this.currentRunId) : undefined;
    return run?.status === "running";
  }

  start(request: SyncRunCreateRequest): SyncRun {
    const current = this.currentRunId ? this.runs.get(this.currentRunId) : undefined;
    if (current && current.status === "running") {
      throw new HttpError(409, "SYNC_RUN_ACTIVE", "已有同步任务正在进行，请等待完成或先取消。", {
        runId: current.id,
      });
    }
    const rows = this.resolveAccounts(request);
    const force =
      request.force ?? (request.accountIds !== undefined && request.providerIds === undefined);
    const applyEligibility = !force;
    const skipFreshMinutes = applyEligibility
      ? (request.skipFreshMinutes ??
        readSettings(this.database, this.config.accountsDirectory).sync.skipFreshMinutes)
      : 0;
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const run: RunState = {
      id: randomUUID(),
      status: "running",
      createdAt: now,
      startedAt: now,
      finishedAt: null,
      cancelRequested: false,
      force,
      skipFreshMinutes,
      controller: new AbortController(),
      completion: null,
      items: rows.map((row) => {
        const skip = applyEligibility ? fullRefreshSkip(row, skipFreshMinutes, nowMs) : null;
        const lastListSyncAt = row.lastListSyncAt ? row.lastListSyncAt.toISOString() : null;
        return {
          accountId: row.id,
          accountLabel: row.label,
          provider: row.providerId as ProviderId,
          status: skip ? "skipped" : "queued",
          skipReason: skip?.reason ?? null,
          progress: null,
          stats: emptyStats(),
          events: skip ? [{ at: now, level: "info", message: skip.message }] : [],
          domainCount: null,
          removed: null,
          error: null,
          lastListSyncAt,
          startedAt: null,
          finishedAt: skip ? now : null,
        };
      }),
    };
    this.runs.set(run.id, run);
    this.currentRunId = run.id;
    this.trimRuns();
    run.completion = this.execute(run).catch((error) => {
      this.options.onError?.(error, run.id);
      this.failRun(run, error);
    });
    return snapshot(run);
  }

  cancel(id: string): SyncRun {
    const run = this.runs.get(id);
    if (!run) throw new HttpError(404, "NOT_FOUND", "Sync run not found.");
    if (run.status !== "running") return snapshot(run);
    if (!run.cancelRequested) {
      run.cancelRequested = true;
      const now = new Date().toISOString();
      for (const item of run.items) {
        if (item.status === "queued") {
          item.status = "cancelled";
          item.finishedAt = now;
          item.progress = null;
          pushEvent(item, "info", "已取消（排队中）");
        }
      }
      run.controller.abort();
      this.finishIfIdle(run);
    }
    return snapshot(run);
  }

  async dispose(): Promise<void> {
    const pending: Promise<void>[] = [];
    for (const run of this.runs.values()) {
      if (run.status !== "running") continue;
      run.cancelRequested = true;
      run.controller.abort();
      if (run.completion) pending.push(run.completion);
    }
    await Promise.allSettled(pending);
  }

  private resolveAccounts(request: SyncRunCreateRequest) {
    const providerIds = request.providerIds ? [...new Set(request.providerIds)] : [];
    const accountIds = request.accountIds ? [...new Set(request.accountIds)] : [];
    if (providerIds.length === 0 && accountIds.length === 0) {
      const rows = listAccountRows(this.database).filter((row) => row.kind === "live");
      if (rows.length === 0) {
        throw new HttpError(422, "NO_SYNCABLE_ACCOUNTS", "没有可同步的真实账号。");
      }
      return rows;
    }

    const rows: AccountRow[] = [];
    const seen = new Set<string>();
    if (providerIds.length > 0) {
      const selectedProviders = new Set<ProviderId>(providerIds);
      for (const row of listAccountRows(this.database)) {
        if (row.kind !== "live") continue;
        const provider = row.providerId as ProviderId;
        if (!selectedProviders.has(provider) || seen.has(row.id)) continue;
        seen.add(row.id);
        rows.push(row);
      }
    }
    for (const accountId of accountIds) {
      if (seen.has(accountId)) continue;
      const row = getAccountRow(this.database, accountId);
      if (!row) throw new HttpError(404, "NOT_FOUND", `Account not found: ${accountId}`);
      if (row.kind !== "live") {
        throw new HttpError(400, "SYNC_NOT_SUPPORTED", "Mock 账号不需要同步。");
      }
      seen.add(accountId);
      rows.push(row);
    }
    if (rows.length === 0) {
      throw new HttpError(422, "NO_SYNCABLE_ACCOUNTS", "没有可同步的真实账号。");
    }
    return rows;
  }

  private async execute(run: RunState): Promise<void> {
    const active = new Set<Promise<void>>();
    const lanes = new Map<ProviderId, ProviderLane>();
    for (const item of run.items) {
      let lane = lanes.get(item.provider);
      if (!lane) {
        lane = {
          items: [],
          active: 0,
          concurrency: providerConcurrency(item.provider),
        };
        lanes.set(item.provider, lane);
      }
      lane.items.push(item);
    }

    try {
      while (true) {
        for (const lane of lanes.values()) {
          while (
            !run.controller.signal.aborted &&
            lane.active < lane.concurrency &&
            active.size < MAX_CONCURRENT_ACCOUNTS
          ) {
            const next = lane.items.find((item) => item.status === "queued");
            if (!next) break;
            next.status = "running";
            next.startedAt = new Date().toISOString();
            pushEvent(next, "info", "开始同步");
            lane.active += 1;
            let tracked!: Promise<void>;
            tracked = this.runItem(run, next).finally(() => {
              active.delete(tracked);
              lane.active -= 1;
            });
            active.add(tracked);
          }
        }
        if (active.size === 0) break;
        await Promise.race(active);
      }
    } finally {
      const now = new Date().toISOString();
      for (const item of run.items) {
        if (item.status === "queued" || item.status === "running") {
          item.status = "cancelled";
          item.finishedAt = now;
          item.progress = null;
          pushEvent(item, "info", "同步已取消");
        }
      }
      this.finish(run);
    }
  }

  private async runItem(run: RunState, item: SyncRunItem): Promise<void> {
    try {
      const result = await syncAccountDomains(this.database, this.config, item.accountId, {
        signal: run.controller.signal,
        onProgress: (progress: ProviderSyncProgress) => {
          if (progress.stats) item.stats = { ...item.stats, ...progress.stats };
          item.progress = {
            phase: progress.phase,
            processed: progress.processed,
            total: progress.total,
            current: progress.current,
            detail: progress.detail,
          };
        },
        onEvent: (event) => pushEvent(item, event.level, event.message),
      });
      item.status = "succeeded";
      item.domainCount = result.domainCount;
      item.removed = result.removed;
      item.lastListSyncAt = new Date().toISOString();
      pushEvent(
        item,
        "info",
        `同步完成：${result.domainCount} 个域名${result.removed > 0 ? `，移除 ${result.removed} 个陈旧记录` : ""}`,
      );
    } catch (error) {
      if (run.controller.signal.aborted || isSyncAbortError(error)) {
        item.status = "cancelled";
        item.error = null;
        pushEvent(item, "info", "同步已取消");
      } else {
        item.status = "failed";
        item.error = error instanceof Error ? error.message : "域名同步失败。";
        pushEvent(item, "warn", `同步失败：${item.error}`);
      }
    } finally {
      item.progress = null;
      item.finishedAt = new Date().toISOString();
    }
  }

  private finishIfIdle(run: RunState): void {
    if (run.status !== "running") return;
    const hasPending = run.items.some(
      (item) => item.status === "queued" || item.status === "running",
    );
    if (!hasPending) this.finish(run);
  }

  private finish(run: RunState): void {
    if (run.status !== "running") return;
    run.finishedAt = new Date().toISOString();
    const summary = summarize(run.items);
    const attempted = summary.total - summary.skipped;
    if (summary.cancelled > 0) run.status = "cancelled";
    else if (attempted > 0 && summary.failed === attempted) run.status = "failed";
    else if (summary.failed > 0) run.status = "partial";
    else run.status = "completed";
  }

  private failRun(run: RunState, error: unknown): void {
    const message = error instanceof Error ? error.message : "同步任务异常中止。";
    const now = new Date().toISOString();
    for (const item of run.items) {
      if (item.status === "failed" || item.status === "succeeded" || item.status === "cancelled") {
        continue;
      }
      item.status = "failed";
      item.error = message;
      item.progress = null;
      item.finishedAt = now;
      pushEvent(item, "warn", `任务异常中止：${message}`);
    }
    this.finish(run);
  }

  private trimRuns(): void {
    if (this.runs.size <= MAX_RETAINED_RUNS) return;
    for (const [id, run] of this.runs) {
      if (this.runs.size <= MAX_RETAINED_RUNS) break;
      if (id === this.currentRunId || run.status === "running") continue;
      this.runs.delete(id);
    }
  }
}
