import type { LifecycleBusyDetails, RuntimeCapabilities } from "@domain-dashboard/shared";

export type LifecycleMenuAction = "quit" | "stop" | "restart";

export interface DesktopLifecycleOptions {
  force?: boolean;
}

export type DesktopLifecycleResult =
  | { ok: true; url?: string }
  | { ok: false; code: "LIFECYCLE_BUSY"; details: LifecycleBusyDetails }
  | { ok: false; code: "LIFECYCLE_FAILED"; message: string };

export interface DesktopBridge {
  host: "electron";
  quitApp(options?: DesktopLifecycleOptions): Promise<DesktopLifecycleResult>;
  stopService?(): Promise<void>;
  restartService?(options?: DesktopLifecycleOptions): Promise<DesktopLifecycleResult>;
  selectDirectory?(options?: { defaultPath?: string }): Promise<string | null>;
}

export interface ResolvedLifecycleCapabilities {
  host: "browser" | "webui" | "electron";
  actions: {
    quitApp: boolean;
    stopService: boolean;
    restartService: boolean;
  };
  bridge: DesktopBridge | null;
}

declare global {
  interface Window {
    ddDesktop?: DesktopBridge;
  }
}

function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const candidate = window.ddDesktop as unknown;
  if (!candidate || typeof candidate !== "object") return null;
  const bridge = candidate as Partial<DesktopBridge>;
  if (
    bridge.host !== "electron" ||
    typeof bridge.quitApp !== "function" ||
    (bridge.stopService !== undefined && typeof bridge.stopService !== "function") ||
    (bridge.restartService !== undefined && typeof bridge.restartService !== "function") ||
    (bridge.selectDirectory !== undefined && typeof bridge.selectDirectory !== "function")
  ) {
    return null;
  }
  return bridge as DesktopBridge;
}

export function resolveLifecycleCapabilities(
  runtime: RuntimeCapabilities | undefined,
): ResolvedLifecycleCapabilities {
  const bridge = getDesktopBridge();
  return {
    host: bridge?.host ?? runtime?.host ?? "browser",
    actions: {
      quitApp: Boolean(bridge && typeof bridge.quitApp === "function"),
      stopService:
        typeof bridge?.stopService === "function" || Boolean(runtime?.actions.stopService),
      restartService:
        typeof bridge?.restartService === "function" || Boolean(runtime?.actions.restartService),
    },
    bridge,
  };
}
