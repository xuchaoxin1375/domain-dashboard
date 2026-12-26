import { createHash } from "node:crypto";
import { SyncAbortError } from "./types.js";

interface QueueJob {
  intervalMs: number;
  signal?: AbortSignal;
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  settled: boolean;
  onAbort: () => void;
}

interface LaneState {
  queue: QueueJob[];
  draining: boolean;
  lastStartedAt: number;
}

const lanes = new Map<string, LaneState>();

/** Stable, non-reversible rate-limit key for a provider credential or account scope. */
export function providerRateLimitIdentity(provider: string, ...parts: string[]): string {
  const hash = createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 16);
  return `${provider}:${hash}`;
}

/** Test helper: clear all in-process pacing state. */
export function resetProviderRateLimiters(): void {
  lanes.clear();
}

function sleepUntil(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(new SyncAbortError());
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const abort = () => {
      clearTimeout(timer);
      reject(new SyncAbortError());
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function drain(lane: LaneState): Promise<void> {
  if (lane.draining) return;
  lane.draining = true;
  try {
    while (lane.queue.length > 0) {
      const job = lane.queue.shift();
      if (!job) break;
      if (job.settled) continue;
      if (job.signal?.aborted) {
        job.settled = true;
        job.signal.removeEventListener("abort", job.onAbort);
        job.reject(new SyncAbortError());
        continue;
      }
      const waitMs = lane.lastStartedAt + job.intervalMs - Date.now();
      if (waitMs > 0) {
        try {
          await sleepUntil(waitMs, job.signal);
        } catch (error) {
          if (!job.settled) {
            job.settled = true;
            job.signal?.removeEventListener("abort", job.onAbort);
            job.reject(error);
          }
          continue;
        }
      }
      if (job.settled) continue;
      if (job.signal?.aborted) {
        job.settled = true;
        job.signal.removeEventListener("abort", job.onAbort);
        job.reject(new SyncAbortError());
        continue;
      }
      lane.lastStartedAt = Date.now();
      try {
        const result = await job.task();
        if (!job.settled) {
          job.settled = true;
          job.signal?.removeEventListener("abort", job.onAbort);
          job.resolve(result);
        }
      } catch (error) {
        if (!job.settled) {
          job.settled = true;
          job.signal?.removeEventListener("abort", job.onAbort);
          job.reject(error);
        }
      }
    }
  } finally {
    lane.draining = false;
    if (lane.queue.length > 0) void drain(lane);
  }
}

/**
 * Process-wide FIFO pacer keyed by rate-limit scope (for example a provider API key
 * or the NameSilo egress IP). The first request starts immediately; each following
 * request starts no earlier than `minIntervalMs` after the previous request started.
 * Waiting and running tasks are abortable through `signal`.
 */
export function withProviderRateLimit<T>(
  key: string,
  minIntervalMs: number,
  task: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(new SyncAbortError());
  const interval = Number.isFinite(minIntervalMs) ? Math.max(0, minIntervalMs) : 0;
  let lane = lanes.get(key);
  if (!lane) {
    lane = { queue: [], draining: false, lastStartedAt: 0 };
    lanes.set(key, lane);
  }
  const laneState = lane;
  return new Promise<T>((resolve, reject) => {
    const job: QueueJob = {
      intervalMs: interval,
      signal,
      task: task as () => Promise<unknown>,
      resolve: resolve as (value: unknown) => void,
      reject,
      settled: false,
      onAbort: () => {
        if (job.settled) return;
        job.settled = true;
        signal?.removeEventListener("abort", job.onAbort);
        reject(new SyncAbortError());
      },
    };
    signal?.addEventListener("abort", job.onAbort, { once: true });
    laneState.queue.push(job);
    void drain(laneState);
  });
}
