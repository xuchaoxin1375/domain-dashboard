import { randomUUID } from "node:crypto";
import {
  DEFAULT_WHOIS_CONCURRENCY,
  MAX_WHOIS_BATCH,
  MAX_WHOIS_CONCURRENCY,
  MIN_WHOIS_CONCURRENCY,
  type WhoisBatchItem,
  type WhoisJob,
  type WhoisLookupResult,
} from "@domain-dashboard/shared";
import { HttpError } from "../http/errors.js";
import type { WhoisJobHistoryRecorder } from "./history.js";
import {
  invalidWhoisResult,
  normalizeWhoisInput,
  type WhoisServiceLookupOptions,
  whoisErrorMessage,
} from "./lookup.js";
import { emptyWhoisBatchItem, summarizeWhoisItems } from "./model.js";

export interface WhoisLookupProvider {
  lookup(domain: string, options?: WhoisServiceLookupOptions): Promise<WhoisLookupResult>;
}

export interface WhoisJobManagerOptions {
  concurrency?: number;
  concurrencyProvider?: () => number;
  history?: WhoisJobHistoryRecorder;
  onHistoryError?: (error: unknown, jobId: string) => void;
  now?: () => number;
  createId?: () => string;
}

interface JobState {
  job: WhoisJob;
  retryDomains: Set<string>;
}

function invalidBatchItem(domain: string, now: number): WhoisBatchItem {
  const { raw: _raw, ...item } = invalidWhoisResult(domain, new Date(now));
  return { ...item, startedAt: null };
}

function applyLookupResult(item: WhoisBatchItem, result: WhoisLookupResult): void {
  const { raw: _raw, ...fields } = result;
  Object.assign(item, fields, { domain: item.domain, startedAt: item.startedAt });
}

function snapshotJob(job: WhoisJob): WhoisJob {
  return structuredClone(job);
}

/**
 * In-memory single-slot batch job manager. One running or most-recent
 * completed job is retained in memory; completed history rows are persisted
 * through the optional history recorder.
 */
export class WhoisJobManager {
  private state: JobState | null = null;
  private running: Promise<void> | null = null;
  private disposed = false;
  private readonly abortController = new AbortController();
  private readonly fallbackConcurrency: number;
  private readonly concurrencyProvider?: () => number;
  private readonly history?: WhoisJobHistoryRecorder;
  private readonly onHistoryError?: (error: unknown, jobId: string) => void;
  private readonly now: () => number;
  private readonly createId: () => string;

  constructor(
    private readonly service: WhoisLookupProvider,
    options: WhoisJobManagerOptions = {},
  ) {
    const configured = Math.floor(options.concurrency ?? DEFAULT_WHOIS_CONCURRENCY);
    this.fallbackConcurrency = Number.isFinite(configured)
      ? Math.max(MIN_WHOIS_CONCURRENCY, Math.min(MAX_WHOIS_CONCURRENCY, configured))
      : DEFAULT_WHOIS_CONCURRENCY;
    this.concurrencyProvider = options.concurrencyProvider;
    this.history = options.history;
    this.onHistoryError = options.onHistoryError;
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? randomUUID;
  }

  current(): WhoisJob | null {
    return this.state ? snapshotJob(this.state.job) : null;
  }

  get(id: string): WhoisJob | null {
    return this.state?.job.id === id ? snapshotJob(this.state.job) : null;
  }

  createJob(domains: string[]): WhoisJob {
    const existing = this.state?.job;
    if (existing?.status === "running") {
      throw new HttpError(409, "WHOIS_JOB_ACTIVE", "已有注册局查询任务进行中，请等待完成。", {
        jobId: existing.id,
      });
    }

    const now = this.now();
    const createdAt = new Date(now).toISOString();
    const items: WhoisBatchItem[] = [];
    const seen = new Set<string>();
    for (const raw of domains) {
      const normalized = normalizeWhoisInput(raw);
      if (!normalized) continue;
      const key = normalized.domain.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (items.length >= MAX_WHOIS_BATCH) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          `最多一次查询 ${MAX_WHOIS_BATCH} 个域名，请分批查询。`,
        );
      }
      items.push(
        normalized.valid
          ? emptyWhoisBatchItem(normalized.domain)
          : invalidBatchItem(normalized.domain, now),
      );
    }
    if (items.length === 0) {
      throw new HttpError(400, "VALIDATION_ERROR", "请至少输入一个域名。");
    }

    const queue = items.filter((item) => item.status === "queued");
    const job: WhoisJob = {
      id: this.createId(),
      status: queue.length > 0 ? "running" : "completed",
      concurrency: this.resolveConcurrency(),
      createdAt,
      startedAt: createdAt,
      finishedAt: queue.length > 0 ? null : createdAt,
      summary: summarizeWhoisItems(items),
      items,
    };
    const state: JobState = { job, retryDomains: new Set() };
    this.state = state;
    this.recordJob(job, () => this.history?.insertJob(snapshotJob(job)));
    if (queue.length > 0) {
      this.startExecution(state, queue);
    }
    return snapshotJob(job);
  }

  retry(id: string, domains?: readonly string[]): WhoisJob {
    const state = this.requireState(id);
    const job = state.job;
    if (job.status === "running") {
      throw new HttpError(409, "WHOIS_JOB_RUNNING", "任务仍在运行，请等待完成后再重试。");
    }
    let requested: Set<string> | null = null;
    if (domains && domains.length > 0) {
      const byDomain = new Map(job.items.map((item) => [item.domain, item]));
      if (domains.some((domain) => !byDomain.has(domain))) {
        throw new HttpError(400, "VALIDATION_ERROR", "所选重试范围包含不属于当前任务的域名。");
      }
      if (
        domains.some((domain) => {
          const item = byDomain.get(domain);
          return item !== undefined && item.status !== "failed" && item.status !== "timeout";
        })
      ) {
        throw new HttpError(409, "NO_RETRYABLE_ITEMS", "仅失败或超时的域名可以重试。");
      }
      requested = new Set(domains);
    }
    const retryable: Array<{ position: number; item: WhoisBatchItem }> = [];
    job.items.forEach((item, position) => {
      if (requested && !requested.has(item.domain)) return;
      if (item.status === "failed" || item.status === "timeout") {
        Object.assign(item, emptyWhoisBatchItem(item.domain, "queued"));
        state.retryDomains.add(item.domain);
        retryable.push({ position, item });
      }
    });
    if (retryable.length === 0) {
      throw new HttpError(409, "NO_RETRYABLE_ITEMS", "没有需要重试的失败或超时项。");
    }
    job.status = "running";
    job.finishedAt = null;
    job.summary = summarizeWhoisItems(job.items);
    this.persistJob(job);
    for (const { position, item } of retryable) {
      this.persistItem(job, position, item);
    }
    this.startExecution(
      state,
      retryable.map((entry) => entry.item),
    );
    return snapshotJob(job);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.abortController.abort();
    await this.running?.catch(() => undefined);
  }

  private resolveConcurrency(): number {
    let candidate = this.fallbackConcurrency;
    if (this.concurrencyProvider) {
      try {
        const provided = Math.floor(this.concurrencyProvider());
        if (Number.isFinite(provided)) candidate = provided;
      } catch {
        candidate = this.fallbackConcurrency;
      }
    }
    return Math.max(MIN_WHOIS_CONCURRENCY, Math.min(MAX_WHOIS_CONCURRENCY, candidate));
  }

  private recordJob(job: WhoisJob, action: () => void): void {
    try {
      action();
    } catch (error) {
      this.onHistoryError?.(error, job.id);
    }
  }

  private persistJob(job: WhoisJob): void {
    if (!this.history) return;
    this.recordJob(job, () => this.history?.saveJob(snapshotJob(job)));
  }

  private persistItem(job: WhoisJob, position: number, item: WhoisBatchItem): void {
    if (!this.history) return;
    this.recordJob(job, () =>
      this.history?.saveItem(snapshotJob(job), position, structuredClone(item)),
    );
  }

  private requireState(id: string): JobState {
    if (!this.state || this.state.job.id !== id) {
      throw new HttpError(404, "NOT_FOUND", "WHOIS job not found.");
    }
    return this.state;
  }

  private startExecution(state: JobState, queue: WhoisBatchItem[]): void {
    const run = this.execute(state, queue);
    this.running = run;
    void run.catch(() => undefined);
  }

  private async execute(state: JobState, queue: WhoisBatchItem[]): Promise<void> {
    const job = state.job;
    job.status = "running";
    job.finishedAt = null;
    job.summary = summarizeWhoisItems(job.items);
    await Promise.resolve();
    const workerCount = Math.max(1, Math.min(job.concurrency, queue.length));
    await Promise.all(Array.from({ length: workerCount }, () => this.worker(state, queue)));
    if (this.disposed) return;
    job.status = "completed";
    job.finishedAt = new Date(this.now()).toISOString();
    job.summary = summarizeWhoisItems(job.items);
    state.retryDomains.clear();
    this.persistJob(job);
  }

  private async worker(state: JobState, queue: WhoisBatchItem[]): Promise<void> {
    const job = state.job;
    while (!this.disposed) {
      const item = queue.shift();
      if (!item) return;
      const position = job.items.indexOf(item);
      const forceRefresh = state.retryDomains.delete(item.domain);
      item.status = "running";
      item.startedAt = new Date(this.now()).toISOString();
      job.summary = summarizeWhoisItems(job.items);
      if (position >= 0) this.persistItem(job, position, item);
      try {
        const result = await this.service.lookup(item.domain, {
          forceRefresh,
          signal: this.abortController.signal,
        });
        if (this.disposed) return;
        applyLookupResult(item, result);
      } catch {
        if (this.disposed) return;
        const startedAt = item.startedAt;
        Object.assign(item, emptyWhoisBatchItem(item.domain, "failed"), {
          errorCode: "INTERNAL_LOOKUP_ERROR",
          errorMessage: whoisErrorMessage("unknown"),
          fetchedAt: new Date(this.now()).toISOString(),
          startedAt,
        });
      }
      job.summary = summarizeWhoisItems(job.items);
      if (position >= 0) this.persistItem(job, position, item);
    }
  }
}
