import { describe, expect, it } from "vitest";
import { buildShutdownMessage, describeBusyWork, parseServiceMessage } from "../src/protocol.js";

describe("desktop lifecycle protocol", () => {
  it("builds and parses valid messages", () => {
    expect(buildShutdownMessage("restart", true, "req-1")).toEqual({
      type: "shutdown",
      action: "restart",
      force: true,
      requestId: "req-1",
    });
    expect(
      parseServiceMessage({
        type: "lifecycle-busy",
        requestId: "req-1",
        details: { activeSyncRun: true, activeBatches: 2, runningOperations: 3 },
      }),
    ).toEqual({
      type: "lifecycle-busy",
      requestId: "req-1",
      details: { activeSyncRun: true, activeBatches: 2, runningOperations: 3 },
    });
  });

  it("rejects malformed messages", () => {
    expect(parseServiceMessage(null)).toBeNull();
    expect(parseServiceMessage("busy")).toBeNull();
    expect(parseServiceMessage({ type: "other", requestId: "r" })).toBeNull();
    expect(
      parseServiceMessage({
        type: "lifecycle-busy",
        requestId: "r",
        details: { activeSyncRun: "yes", activeBatches: 0, runningOperations: 0 },
      }),
    ).toBeNull();
    expect(
      parseServiceMessage({
        type: "lifecycle-busy",
        details: { activeSyncRun: false, activeBatches: -1, runningOperations: 0 },
      }),
    ).toBeNull();
  });

  it("describes active work with the same wording as the frontend dialog", () => {
    expect(describeBusyWork({ activeSyncRun: false, activeBatches: 0, runningOperations: 0 })).toBe(
      "",
    );
    expect(describeBusyWork({ activeSyncRun: true, activeBatches: 2, runningOperations: 1 })).toBe(
      "1 个同步任务、2 个名称服务器批次、1 个名称服务器变更操作",
    );
  });
});
