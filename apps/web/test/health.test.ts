import { describe, expect, it } from "vitest";
import { resolveRestartPollState } from "../src/lib/health.js";

describe("restart health polling", () => {
  it("waits for a changed startedAt when the previous value is known", () => {
    const previousStartedAt = "2026-12-17T10:00:00.000Z";
    expect(
      resolveRestartPollState({
        healthy: true,
        startedAt: previousStartedAt,
        previousStartedAt,
        downSeen: false,
        elapsedMs: 10_000,
      }),
    ).toEqual({ reload: false, downSeen: false });
    expect(
      resolveRestartPollState({
        healthy: true,
        startedAt: "2026-12-17T10:00:01.000Z",
        previousStartedAt,
        downSeen: false,
        elapsedMs: 10_000,
      }),
    ).toEqual({ reload: true, downSeen: false });
    expect(
      resolveRestartPollState({
        healthy: true,
        startedAt: null,
        previousStartedAt,
        downSeen: true,
        elapsedMs: 10_000,
      }),
    ).toEqual({ reload: false, downSeen: true });
  });

  it("falls back to observing downtime or elapsed time without a previous startedAt", () => {
    expect(
      resolveRestartPollState({
        healthy: true,
        startedAt: "2026-12-17T10:00:00.000Z",
        previousStartedAt: null,
        downSeen: false,
        elapsedMs: 1_000,
      }),
    ).toEqual({ reload: false, downSeen: false });
    expect(
      resolveRestartPollState({
        healthy: true,
        startedAt: "2026-12-17T10:00:00.000Z",
        previousStartedAt: null,
        downSeen: false,
        elapsedMs: 5_000,
      }),
    ).toEqual({ reload: true, downSeen: false });
    expect(
      resolveRestartPollState({
        healthy: false,
        startedAt: null,
        previousStartedAt: null,
        downSeen: false,
        elapsedMs: 1_000,
      }),
    ).toEqual({ reload: false, downSeen: true });
    expect(
      resolveRestartPollState({
        healthy: true,
        startedAt: "2026-12-17T10:00:01.000Z",
        previousStartedAt: null,
        downSeen: true,
        elapsedMs: 1_000,
      }),
    ).toEqual({ reload: true, downSeen: true });
  });
});
