import { afterEach, describe, expect, it } from "vitest";
import { dynadotDelayMs } from "../src/providers/dynadot/api.js";
import { hostingerDelayMs } from "../src/providers/hostinger/api.js";
import { namesiloDelayMs } from "../src/providers/namesilo/api.js";
import {
  providerRateLimitIdentity,
  resetProviderRateLimiters,
  withProviderRateLimit,
} from "../src/providers/rate-limit.js";
import { SyncAbortError } from "../src/providers/types.js";
import { ultahostDelayMs } from "../src/providers/ultahost/api.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

afterEach(() => {
  resetProviderRateLimiters();
});

describe("withProviderRateLimit", () => {
  it("starts the first request immediately and paces later starts by interval", async () => {
    const starts: number[] = [];
    const before = Date.now();
    const requests = [0, 1, 2].map(() =>
      withProviderRateLimit("pace:key", 40, async () => {
        starts.push(Date.now());
        await sleep(5);
      }),
    );
    await Promise.all(requests);
    expect(starts).toHaveLength(3);
    expect((starts[0] ?? 0) - before).toBeLessThan(30);
    expect((starts[1] ?? 0) - (starts[0] ?? 0)).toBeGreaterThanOrEqual(32);
    expect((starts[2] ?? 0) - (starts[1] ?? 0)).toBeGreaterThanOrEqual(32);
  });

  it("does not overlap requests with the same key and waits for slow tasks", async () => {
    const events: string[] = [];
    const starts: number[] = [];
    const first = withProviderRateLimit("slow:key", 20, async () => {
      events.push("first:start");
      starts.push(Date.now());
      await sleep(70);
      events.push("first:end");
    });
    const second = withProviderRateLimit("slow:key", 20, async () => {
      events.push("second:start");
      starts.push(Date.now());
    });
    await Promise.all([first, second]);
    expect(events).toEqual(["first:start", "first:end", "second:start"]);
    expect((starts[1] ?? 0) - (starts[0] ?? 0)).toBeGreaterThanOrEqual(60);
  });

  it("runs different keys in parallel and keeps identities non-reversible", async () => {
    const starts: number[] = [];
    const identityA = providerRateLimitIdentity("provider", "secret-a");
    const identityB = providerRateLimitIdentity("provider", "secret-b");
    expect(identityA).not.toBe(identityB);
    expect(identityA).not.toContain("secret-a");
    const before = Date.now();
    await Promise.all([
      withProviderRateLimit(identityA, 100, async () => {
        await sleep(15);
        starts.push(Date.now());
      }),
      withProviderRateLimit(identityB, 100, async () => {
        await sleep(15);
        starts.push(Date.now());
      }),
    ]);
    expect(Math.max(...starts) - before).toBeLessThan(90);
  });

  it("treats zero and invalid intervals as no wait", async () => {
    const starts: number[] = [];
    await Promise.all([
      withProviderRateLimit("zero:key", 0, async () => {
        starts.push(Date.now());
      }),
      withProviderRateLimit("zero:key", 0, async () => {
        starts.push(Date.now());
      }),
      withProviderRateLimit("zero:key", Number.NaN, async () => {
        starts.push(Date.now());
      }),
    ]);
    expect(starts).toHaveLength(3);
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(25);
  });

  it("rejects queued work immediately on abort without running it", async () => {
    const controller = new AbortController();
    let secondRan = false;
    const first = withProviderRateLimit("abort:key", 80, async () => {
      await sleep(60);
    });
    const second = withProviderRateLimit(
      "abort:key",
      80,
      async () => {
        secondRan = true;
      },
      controller.signal,
    );
    const startedAt = Date.now();
    controller.abort();
    await expect(second).rejects.toBeInstanceOf(SyncAbortError);
    expect(Date.now() - startedAt).toBeLessThan(30);
    await first;
    expect(secondRan).toBe(false);
  });

  it("rejects running work on abort while keeping the queue serialized", async () => {
    const controller = new AbortController();
    let release!: () => void;
    let secondRan = false;
    const first = withProviderRateLimit(
      "abort-run:key",
      20,
      () =>
        new Promise<string>((resolve) => {
          release = () => resolve("done");
        }),
      controller.signal,
    );
    const second = withProviderRateLimit("abort-run:key", 20, async () => {
      secondRan = true;
    });
    controller.abort();
    await expect(first).rejects.toBeInstanceOf(SyncAbortError);
    await sleep(10);
    expect(secondRan).toBe(false);
    release();
    await second;
    expect(secondRan).toBe(true);
  });
});

describe("provider default pacing intervals", () => {
  it("uses conservative defaults when env overrides are absent", () => {
    const keys = [
      "HOSTINGER_DETAIL_DELAY_MS",
      "NAMESILO_DETAIL_DELAY_MS",
      "ULTAHOST_DETAIL_DELAY_MS",
      "DYNADOT_DETAIL_DELAY_MS",
    ] as const;
    const previous = new Map<string, string | undefined>(
      keys.map((key) => [key, process.env[key]]),
    );
    try {
      for (const key of keys) delete process.env[key];
      expect(hostingerDelayMs()).toBe(700);
      expect(namesiloDelayMs()).toBe(1000);
      expect(ultahostDelayMs()).toBe(1000);
      expect(dynadotDelayMs()).toBe(1000);
    } finally {
      for (const key of keys) {
        const value = previous.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
