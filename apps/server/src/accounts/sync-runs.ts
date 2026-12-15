import { randomUUID } from "node:crypto";
import type {
  ProviderId,
  SyncProgress,
  SyncRun,
  SyncRunCreateRequest,
  SyncRunItem,
  SyncRunSummary,
} from "@domain-dashboard/shared";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { syncAccountDomains } from "../domains/sync.js";
import { HttpError } from "../http/errors.js";
import { isSyncAbortError } from "../providers/types.js";
import { getAccountRow, listAccountRows } from "./repository.js";

const MAX_CONCURRENT_ACCOUNTS = 3;
const PROVIDER_CONCURRENCY: Partial<Record<ProviderId, number>> = {
  spaceship: 3,
  hostinger: 1,
  openprovider: 1,
};
const MAX_RETAINED_RUNS = 20;

interface RunState {
  id: string;
  status: SyncRun["status"];
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  cancelRequested: boolean;
  items: SyncRunItem[];
  controller: AbortController;
  completion: Promise<void> | null;
}

function summarize(items: SyncRunItem[]): SyncRunSummary {
  const summary: SyncRunSummary = {
    total: items.length,
    queued: 0,
    running: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const item of items) summary[item.status] += 1;
  return summary;
}

function snapshot(run: RunState): SyncRun {
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    cancelRequested: run.cancelRequested,
    summary: summarize(run.items),
    items: run.items.map((item) => ({
      ...item,
      progress: item.progress
        ? {
            phase: item.progress.phase,
            processed: item.progress.processed,
            total: item.progress.total,
            current: item.progress.current,
          }
        : null,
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

  start(request: SyncRunCreateRequest): SyncRun {
    const current = this.currentRunId ? this.runs.get(this.currentRunId) : undefined;
    if (current && current.status === "running") {
      throw new HttpError(409, "SYNC_RUN_ACTIVE", "已有同步任务正在进行，请等待完成或先取消。", {
        runId: current.id,
      });
    }
    const rows = this.resolveAccounts(request.accountIds);
    const now = new Date().toISOString();
    const run: RunState = {
      id: randomUUID(),
      status: "running",
      createdAt: now,
      startedAt: now,
      finishedAt: null,
      cancelRequested: false,
      controller: new AbortController(),
      completion: null,
      items: rows.map((row) => ({
        accountId: row.id,
        accountLabel: row.label,
        provider: row.providerId as ProviderId,
        status: "queued",
        progress: null,
        domainCount: null,
        removed: null,
        error: null,
        startedAt: null,
        finishedAt: null,
      })),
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

  private resolveAccounts(accountIds: string[] | undefined) {
    if (accountIds) {
      const seen = new Set<string>();
      const rows = [];
      for (const accountId of accountIds) {
        if (seen.has(accountId)) continue;
        seen.add(accountId);
        const row = getAccountRow(this.database, accountId);
        if (!row) throw new HttpError(404, "NOT_FOUND", `Account not found: ${accountId}`);
        if (row.kind !== "live") {
          throw new HttpError(400, "SYNC_NOT_SUPPORTED", "Mock 账号不需要同步。");
        }
        rows.push(row);
      }
      if (rows.length === 0) {
        throw new HttpError(422, "NO_SYNCABLE_ACCOUNTS", "没有可同步的真实账号。");
      }
      return rows;
    }
    const rows = listAccountRows(this.database).filter((row) => row.kind === "live");
    if (rows.length === 0) {
      throw new HttpError(422, "NO_SYNCABLE_ACCOUNTS", "没有可同步的真实账号。");
    }
    return rows;
  }

  private providerLimit(provider: ProviderId): number {
    return PROVIDER_CONCURRENCY[provider] ?? 1;
  }

  private async execute(run: RunState): Promise<void> {
    const active = new Set<Promise<void>>();
    const providerActive = new Map<ProviderId, number>();
    try {
      while (true) {
        while (!run.controller.signal.aborted && active.size < MAX_CONCURRENT_ACCOUNTS) {
          const next = run.items.find(
            (item) =>
              item.status === "queued" &&
              (providerActive.get(item.provider) ?? 0) < this.providerLimit(item.provider),
          );
          if (!next) break;
          next.status = "running";
          next.startedAt = new Date().toISOString();
          providerActive.set(next.provider, (providerActive.get(next.provider) ?? 0) + 1);
          let tracked!: Promise<void>;
          tracked = this.runItem(run, next).finally(() => {
            active.delete(tracked);
            const left = (providerActive.get(next.provider) ?? 1) - 1;
            if (left <= 0) providerActive.delete(next.provider);
            else providerActive.set(next.provider, left);
          });
          active.add(tracked);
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
        }
      }
      this.finish(run);
    }
  }

  private async runItem(run: RunState, item: SyncRunItem): Promise<void> {
    try {
      const result = await syncAccountDomains(this.database, this.config, item.accountId, {
        signal: run.controller.signal,
        onProgress: (progress: SyncProgress) => {
          item.progress = {
            phase: progress.phase,
            processed: progress.processed,
            total: progress.total,
            current: progress.current,
          };
        },
      });
      item.status = "succeeded";
      item.domainCount = result.domainCount;
      item.removed = result.removed;
    } catch (error) {
      if (run.controller.signal.aborted || isSyncAbortError(error)) {
        item.status = "cancelled";
        item.error = null;
      } else {
        item.status = "failed";
        item.error = error instanceof Error ? error.message : "域名同步失败。";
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
    if (summary.cancelled > 0) run.status = "cancelled";
    else if (summary.failed === summary.total) run.status = "failed";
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
