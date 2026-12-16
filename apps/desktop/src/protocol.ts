import type { LifecycleAction, LifecycleBusyDetails } from "./types.js";

export interface ShutdownMessage {
  type: "shutdown";
  action: LifecycleAction;
  force: boolean;
  requestId: string;
}

export interface LifecycleBusyMessage {
  type: "lifecycle-busy";
  requestId: string;
  details: LifecycleBusyDetails;
}

export function buildShutdownMessage(
  action: LifecycleAction,
  force: boolean,
  requestId: string,
): ShutdownMessage {
  return { type: "shutdown", action, force, requestId };
}

function parseBusyDetails(value: unknown): LifecycleBusyDetails | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.activeSyncRun !== "boolean" ||
    typeof record.activeBatches !== "number" ||
    !Number.isInteger(record.activeBatches) ||
    record.activeBatches < 0 ||
    typeof record.runningOperations !== "number" ||
    !Number.isInteger(record.runningOperations) ||
    record.runningOperations < 0
  ) {
    return null;
  }
  return {
    activeSyncRun: record.activeSyncRun,
    activeBatches: record.activeBatches,
    runningOperations: record.runningOperations,
  };
}

export function parseServiceMessage(value: unknown): LifecycleBusyMessage | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.type !== "lifecycle-busy" || typeof record.requestId !== "string") return null;
  const details = parseBusyDetails(record.details);
  if (!details) return null;
  return { type: "lifecycle-busy", requestId: record.requestId, details };
}

export function hasActiveWork(details: LifecycleBusyDetails): boolean {
  return details.activeSyncRun || details.activeBatches > 0 || details.runningOperations > 0;
}

export function describeBusyWork(details: LifecycleBusyDetails): string {
  const parts: string[] = [];
  if (details.activeSyncRun) parts.push("1 个同步任务");
  if (details.activeBatches > 0) parts.push(`${details.activeBatches} 个名称服务器批次`);
  if (details.runningOperations > 0) {
    parts.push(`${details.runningOperations} 个名称服务器变更操作`);
  }
  return parts.join("、");
}
