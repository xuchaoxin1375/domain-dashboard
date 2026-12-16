import { describe, expect, it } from "vitest";
import {
  installParentPortShutdownHandler,
  type ParentPortLike,
  type ParentPortMessageEvent,
  parseShutdownRequest,
} from "../src/lifecycle-ipc.js";

function createFakeParentPort(): {
  port: ParentPortLike;
  posted: unknown[];
  emit: (data: unknown) => void;
} {
  let listener: ((event: ParentPortMessageEvent) => void) | null = null;
  const posted: unknown[] = [];
  return {
    posted,
    emit: (data) => {
      listener?.({ data });
    },
    port: {
      on: (_event, next) => {
        listener = next;
      },
      postMessage: (message) => {
        posted.push(message);
      },
    },
  };
}

const idle = { activeSyncRun: false, activeBatches: 0, runningOperations: 0 };
const busy = { activeSyncRun: true, activeBatches: 1, runningOperations: 2 };

describe("parseShutdownRequest", () => {
  it("accepts only valid shutdown requests", () => {
    expect(
      parseShutdownRequest({
        type: "shutdown",
        action: "restart",
        force: true,
        requestId: "req-1",
      }),
    ).toEqual({ action: "restart", force: true, requestId: "req-1" });
    expect(parseShutdownRequest({ type: "shutdown", action: "stop" })).toEqual({
      action: "stop",
      force: false,
      requestId: null,
    });
    expect(parseShutdownRequest({ type: "shutdown", action: "reboot" })).toBeNull();
    expect(parseShutdownRequest({ type: "other", action: "stop" })).toBeNull();
    expect(parseShutdownRequest(null)).toBeNull();
    expect(parseShutdownRequest("shutdown")).toBeNull();
  });
});

describe("installParentPortShutdownHandler", () => {
  it("replies with busy details and keeps running when active work is not forced", () => {
    const fake = createFakeParentPort();
    const actions: string[] = [];
    let forced: { action: string; details: typeof busy } | null = null;
    installParentPortShutdownHandler(fake.port, {
      shutdown: (action) => actions.push(action),
      isShuttingDown: () => false,
      getBusyDetails: () => busy,
      onForcedShutdown: (action, details) => {
        forced = { action, details };
      },
    });
    fake.emit({ type: "shutdown", action: "restart", requestId: "req-busy" });
    expect(fake.posted).toEqual([{ type: "lifecycle-busy", requestId: "req-busy", details: busy }]);
    expect(actions).toEqual([]);
    expect(forced).toBeNull();
  });

  it("shuts down when idle and ignores duplicates while shutting down", () => {
    const fake = createFakeParentPort();
    const actions: string[] = [];
    let shuttingDown = false;
    installParentPortShutdownHandler(fake.port, {
      shutdown: (action) => {
        actions.push(action);
        shuttingDown = true;
      },
      isShuttingDown: () => shuttingDown,
      getBusyDetails: () => idle,
    });
    fake.emit({ type: "shutdown", action: "stop", force: false, requestId: "req-idle" });
    expect(actions).toEqual(["stop"]);
    expect(fake.posted).toEqual([]);
    fake.emit({ type: "shutdown", action: "restart", force: false, requestId: "req-duplicate" });
    expect(actions).toEqual(["stop"]);
  });

  it("logs and shuts down when active work is explicitly forced", () => {
    const fakeForced = createFakeParentPort();
    const forcedActions: string[] = [];
    let forcedLog: { action: string; details: typeof busy } | null = null;
    let shutsDown = false;
    installParentPortShutdownHandler(fakeForced.port, {
      shutdown: (action) => {
        forcedActions.push(action);
        shutsDown = true;
      },
      isShuttingDown: () => shutsDown,
      getBusyDetails: () => busy,
      onForcedShutdown: (action, details) => {
        forcedLog = { action, details };
      },
    });
    fakeForced.emit({ type: "shutdown", action: "restart", force: true, requestId: "req-force" });
    expect(forcedActions).toEqual(["restart"]);
    expect(forcedLog).toEqual({ action: "restart", details: busy });
    expect(fakeForced.posted).toEqual([]);
  });

  it("does not reply or shut down for busy requests without a requestId", () => {
    const fake = createFakeParentPort();
    const actions: string[] = [];
    installParentPortShutdownHandler(fake.port, {
      shutdown: (action) => actions.push(action),
      isShuttingDown: () => false,
      getBusyDetails: () => busy,
    });
    fake.emit({ type: "shutdown", action: "stop" });
    expect(actions).toEqual([]);
    expect(fake.posted).toEqual([]);
  });

  it("ignores invalid messages and shuts down on a second idle request", () => {
    const fake = createFakeParentPort();
    const actions: string[] = [];
    installParentPortShutdownHandler(fake.port, {
      shutdown: (action) => actions.push(action),
      isShuttingDown: () => false,
      getBusyDetails: () => idle,
    });
    fake.emit({ type: "other", action: "stop" });
    expect(actions).toEqual([]);
    fake.emit({ type: "shutdown", action: "stop", requestId: "req-idle" });
    expect(actions).toEqual(["stop"]);
    fake.emit({ type: "shutdown", action: "stop", requestId: "req-2" });
    expect(actions).toEqual(["stop", "stop"]);
  });
});
