import { randomUUID } from "node:crypto";
import {
  MAX_WHOIS_BATCH,
  type WhoisBatchItem,
  type WhoisJob,
  type WhoisLookupResult,
  type WhoisSummary,
} from "@domain-dashboard/shared";
import { HttpError } from "../http/errors.js";
import {
  invalidWhoisResult,
  normalizeWhoisInput,
  type WhoisServiceLookupOptions,
  whoisErrorMessage,
} from "./lookup.js";

export interface WhoisLookupProvider {
  lookup(domain: string, options?: WhoisServiceLookupOptions): Promise<WhoisLookupResult>;
}

export interface WhoisJobManagerOptions {
  concurrency?: number;
  now?: () => number;
  createId?: () => string;
}

interface JobState {
  job: WhoisJob;
  retryDomains: Set<string>;
}

function emptyBatchItem(
  domain: string,
  status: WhoisBatchItem["status"] = "queued",
): WhoisBatchItem {
  return {
    domain,
    status,
    source: null,
    tld: null,
    unicodeName: null,
    punycodeName: null,
    registry: null,
    reseller: null,
    registrar: null,
    registrarIanaId: null,
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [],
    statusDetails: [],
    holdStatuses: [],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    dsRecords: [],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: null,
    durationMs: 0,
    cached: false,
  };
}

function invalidBatchItem(domain: string, now: number): WhoisBatchItem {
  const { raw: _raw, ...item } = invalidWhoisResult(domain, new Date(now));
  return item;
}

function applyLookupResult(item: WhoisBatchItem, result: WhoisLookupResult): void {
  const { raw: _raw, ...fields } = result;
  Object.assign(item, fields, { domain: item.domain });
}

export function summarizeWhoisItems(items: readonly WhoisBatchItem[]): WhoisSummary {
  let queued = 0;
  let running = 0;
  let registered = 0;
  let notRegistered = 0;
  let invalid = 0;
  let timeout = 0;
  let failed = 0;
  let cached = 0;
  for (const item of items) {
    switch (item.status) {
      case "queued":
        queued += 1;
        break;
      case "running":
        running += 1;
        break;
      case "registered":
        registered += 1;
        if (item.cached) cached += 1;
        break;
      case "not_registered":
        notRegistered += 1;
        if (item.cached) cached += 1;
        break;
      case "invalid":
        invalid += 1;
        break;
      case "timeout":
        timeout += 1;
        break;
      case "failed":
        failed += 1;
        break;
    }
  }
  return {
    total: items.length,
    completed: registered + notRegistered + invalid + timeout + failed,
    queued,
    running,
    registered,
    notRegistered,
    invalid,
    timeout,
    failed,
    cached,
  };
}

function snapshotJob(job: WhoisJob): WhoisJob {
  return structuredClone(job);
}

/**
 * In-memory single-slot batch job manager. One running or most-recent
 * completed job is retained; jobs and their raw responses never persist.
 */
export class WhoisJobManager {
  private state: JobState | null = null;
  private running: Promise<void> | null = null;
  private disposed = false;
  private readonly abortController = new AbortController();
  private readonly concurrency: number;
  private readonly now: () => number;
  private readonly createId: () => string;

  constructor(
    private readonly service: WhoisLookupProvider,
    options: WhoisJobManagerOptions = {},
  ) {
    this.concurrency = Math.max(1, Math.floor(options.concurrency ?? 2));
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
      throw new HttpError(409, "WHOIS_JOB_ACTIVE", "已有 WHOIS 查询任务进行中，请等待完成。", {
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
          ? emptyBatchItem(normalized.domain)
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
      createdAt,
      startedAt: createdAt,
      finishedAt: queue.length > 0 ? null : createdAt,
      summary: summarizeWhoisItems(items),
      items,
    };
    const state: JobState = { job, retryDomains: new Set() };
    this.state = state;
    if (queue.length > 0) {
      this.startExecution(state, queue);
    }
    return snapshotJob(job);
  }

  retry(id: string): WhoisJob {
    const state = this.requireState(id);
    const job = state.job;
    if (job.status === "running") {
      throw new HttpError(409, "WHOIS_JOB_RUNNING", "任务仍在运行，请等待完成后再重试。");
    }
    const retryable = job.items.filter(
      (item) => item.status === "failed" || item.status === "timeout",
    );
    if (retryable.length === 0) {
      throw new HttpError(409, "NO_RETRYABLE_ITEMS", "没有需要重试的失败或超时项。");
    }
    for (const item of retryable) {
      Object.assign(item, emptyBatchItem(item.domain, "queued"));
      state.retryDomains.add(item.domain);
    }
    job.status = "running";
    job.finishedAt = null;
    job.summary = summarizeWhoisItems(job.items);
    this.startExecution(state, [...retryable]);
    return snapshotJob(job);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.abortController.abort();
    await this.running?.catch(() => undefined);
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
    const workerCount = Math.max(1, Math.min(this.concurrency, queue.length));
    await Promise.all(Array.from({ length: workerCount }, () => this.worker(state, queue)));
    if (this.disposed) return;
    job.status = "completed";
    job.finishedAt = new Date(this.now()).toISOString();
    job.summary = summarizeWhoisItems(job.items);
    state.retryDomains.clear();
  }

  private async worker(state: JobState, queue: WhoisBatchItem[]): Promise<void> {
    const job = state.job;
    while (!this.disposed) {
      const item = queue.shift();
      if (!item) return;
      const forceRefresh = state.retryDomains.delete(item.domain);
      item.status = "running";
      job.summary = summarizeWhoisItems(job.items);
      try {
        const result = await this.service.lookup(item.domain, {
          forceRefresh,
          signal: this.abortController.signal,
        });
        if (this.disposed) return;
        applyLookupResult(item, result);
      } catch {
        if (this.disposed) return;
        Object.assign(item, emptyBatchItem(item.domain, "failed"), {
          errorCode: "INTERNAL_LOOKUP_ERROR",
          errorMessage: whoisErrorMessage("unknown"),
          fetchedAt: new Date(this.now()).toISOString(),
        });
      }
      job.summary = summarizeWhoisItems(job.items);
    }
  }
}
