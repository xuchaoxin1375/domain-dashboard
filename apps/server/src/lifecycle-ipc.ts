import type { LifecycleAction, LifecycleBusyDetails } from "@domain-dashboard/shared";
import { hasBusyWork } from "./routes/lifecycle.js";

export interface ParentPortMessageEvent {
  data: unknown;
}

export interface ParentPortLike {
  on(event: "message", listener: (event: ParentPortMessageEvent) => void): void;
  postMessage(message: unknown): void;
}

export interface ShutdownRequest {
  action: LifecycleAction;
  force: boolean;
  requestId: string | null;
}

export interface ParentPortShutdownDeps {
  shutdown: (action: LifecycleAction) => void;
  isShuttingDown: () => boolean;
  getBusyDetails: () => LifecycleBusyDetails;
  onForcedShutdown?: (action: LifecycleAction, details: LifecycleBusyDetails) => void;
}

export function parseShutdownRequest(value: unknown): ShutdownRequest | null {
  if (!value || typeof value !== "object") return null;
  const record = value as {
    type?: unknown;
    action?: unknown;
    force?: unknown;
    requestId?: unknown;
  };
  if (record.type !== "shutdown") return null;
  if (record.action !== "stop" && record.action !== "restart") return null;
  return {
    action: record.action,
    force: record.force === true,
    requestId:
      typeof record.requestId === "string" && record.requestId !== "" ? record.requestId : null,
  };
}

export function installParentPortShutdownHandler(
  parentPort: ParentPortLike,
  deps: ParentPortShutdownDeps,
): void {
  parentPort.on("message", (event) => {
    const request = parseShutdownRequest(event?.data);
    if (!request || deps.isShuttingDown()) return;
    const details = deps.getBusyDetails();
    if (hasBusyWork(details) && !request.force) {
      if (request.requestId) {
        parentPort.postMessage({
          type: "lifecycle-busy",
          requestId: request.requestId,
          details,
        });
      }
      return;
    }
    if (request.force && hasBusyWork(details)) {
      deps.onForcedShutdown?.(request.action, details);
    }
    deps.shutdown(request.action);
  });
}
