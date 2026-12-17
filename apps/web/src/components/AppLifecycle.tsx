import type {
  HealthStatus,
  LifecycleBusyDetails,
  RuntimeCapabilities,
} from "@domain-dashboard/shared";
import type { QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, requestLifecycle } from "../api/client.js";
import { resolveRestartPollState } from "../lib/health.js";
import { Icon, type IconName } from "../lib/icons.js";
import {
  type LifecycleMenuAction,
  type ResolvedLifecycleCapabilities,
  resolveLifecycleCapabilities,
} from "../lib/lifecycle.js";
import { Dialog } from "./Dialog.js";

export interface LifecycleDialogState {
  action: LifecycleMenuAction;
  busy: boolean;
  busyDetails: LifecycleBusyDetails | null;
  error: string | null;
}

export type LifecycleScreenState =
  | { kind: "stopped" }
  | { kind: "quitting" }
  | { kind: "restarting"; via: "http" | "bridge"; previousStartedAt?: string | null }
  | { kind: "restart-error"; message: string };

export interface AppLifecycleController {
  capabilities: ResolvedLifecycleCapabilities;
  dialog: LifecycleDialogState | null;
  screen: LifecycleScreenState | null;
  requestAction: (action: LifecycleMenuAction) => void;
  closeDialog: () => void;
  confirmAction: (force?: boolean) => void;
  reloadPage: () => void;
  dismissScreen: () => void;
}

function parseBusyDetails(value: unknown): LifecycleBusyDetails | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.activeSyncRun !== "boolean" ||
    typeof record.activeBatches !== "number" ||
    typeof record.runningOperations !== "number"
  ) {
    return null;
  }
  return {
    activeSyncRun: record.activeSyncRun,
    activeBatches: record.activeBatches,
    runningOperations: record.runningOperations,
  };
}

function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "LIFECYCLE_BUSY":
        return "仍有运行中的任务，需要确认后才能继续。";
      case "LIFECYCLE_DISABLED":
        return "当前运行环境未启用此操作。";
      case "LIFECYCLE_LOCAL_ONLY":
        return "仅允许在服务所在本机执行此操作。";
      case "LIFECYCLE_RESTART_UNSUPPORTED":
        return "当前运行环境不支持重启服务。";
      case "LIFECYCLE_IN_PROGRESS":
        return "服务已在停止或重启过程中。";
      default:
        return error.message || "操作失败，请稍后重试。";
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return "操作失败，请稍后重试。";
}

export function useAppLifecycle(
  runtime: RuntimeCapabilities | undefined,
  queryClient: QueryClient,
): AppLifecycleController {
  const capabilities = useMemo(() => resolveLifecycleCapabilities(runtime), [runtime]);
  const [dialog, setDialog] = useState<LifecycleDialogState | null>(null);
  const [screen, setScreen] = useState<LifecycleScreenState | null>(null);
  const pendingRef = useRef(false);

  const requestAction = useCallback((action: LifecycleMenuAction) => {
    if (pendingRef.current) return;
    setScreen(null);
    setDialog({ action, busy: false, busyDetails: null, error: null });
  }, []);

  const closeDialog = useCallback(() => {
    if (pendingRef.current) return;
    setDialog(null);
  }, []);

  const reloadPage = useCallback(() => {
    queryClient.clear();
    window.location.reload();
  }, [queryClient]);

  const reloadAfterRestart = useCallback(
    (url?: string) => {
      queryClient.clear();
      if (url) {
        try {
          const target = new URL(url, window.location.href);
          if (
            (target.protocol === "http:" || target.protocol === "https:") &&
            target.origin !== window.location.origin
          ) {
            window.location.href = target.href;
            return;
          }
        } catch {
          // Invalid URLs fall back to reloading the current page.
        }
      }
      window.location.reload();
    },
    [queryClient],
  );

  const dismissScreen = useCallback(() => {
    setScreen(null);
  }, []);

  const confirmAction = useCallback(
    async (force = false) => {
      if (!dialog || pendingRef.current) return;
      const { action } = dialog;
      const bridge = capabilities.bridge;
      pendingRef.current = true;
      setDialog((current) => (current ? { ...current, busy: true, error: null } : current));
      const showBridgeBusy = (busyDetails: LifecycleBusyDetails) => {
        setScreen(null);
        setDialog((current) => ({
          action: current?.action ?? action,
          busy: false,
          busyDetails,
          error: null,
        }));
      };
      const showDialogError = (message: string) => {
        setScreen(null);
        setDialog((current) => ({
          action: current?.action ?? action,
          busy: false,
          busyDetails: null,
          error: message,
        }));
      };
      try {
        if (action === "quit") {
          if (!bridge) throw new Error("当前宿主不支持退出应用。");
          setDialog(null);
          setScreen({ kind: "quitting" });
          try {
            const result = await bridge.quitApp({ force });
            if (!result.ok) {
              if (result.code === "LIFECYCLE_BUSY" && !force) {
                showBridgeBusy(result.details);
                return;
              }
              showDialogError(
                result.code === "LIFECYCLE_FAILED" ? result.message : "退出应用失败，请稍后重试。",
              );
            }
          } catch (error) {
            showDialogError(apiErrorMessage(error));
          }
          return;
        }
        if (action === "stop") {
          if (bridge?.stopService) {
            await bridge.stopService();
            setDialog(null);
            setScreen({ kind: "stopped" });
          } else {
            await requestLifecycle("stop", { force });
            setDialog(null);
            setScreen({ kind: "stopped" });
          }
          return;
        }
        if (bridge?.restartService) {
          setDialog(null);
          setScreen({ kind: "restarting", via: "bridge" });
          try {
            const result = await bridge.restartService({ force });
            if (!result.ok) {
              if (result.code === "LIFECYCLE_BUSY" && !force) {
                showBridgeBusy(result.details);
                return;
              }
              setScreen({
                kind: "restart-error",
                message:
                  result.code === "LIFECYCLE_FAILED" && result.message
                    ? result.message
                    : "服务未能重新启动，请检查日志后重试。",
              });
              return;
            }
            reloadAfterRestart(result.url);
          } catch (error) {
            setScreen({ kind: "restart-error", message: apiErrorMessage(error) });
          }
          return;
        }
        const previousStartedAt =
          queryClient.getQueryData<HealthStatus>(["health"])?.startedAt ?? null;
        await requestLifecycle("restart", { force });
        setDialog(null);
        setScreen({ kind: "restarting", via: "http", previousStartedAt });
      } catch (error) {
        if (error instanceof ApiError && error.code === "LIFECYCLE_BUSY" && !force) {
          const busyDetails = parseBusyDetails(error.details);
          if (busyDetails) {
            setDialog((current) =>
              current ? { ...current, busy: false, busyDetails, error: null } : current,
            );
            return;
          }
        }
        setDialog((current) =>
          current ? { ...current, busy: false, error: apiErrorMessage(error) } : current,
        );
      } finally {
        pendingRef.current = false;
      }
    },
    [capabilities.bridge, dialog, queryClient, reloadAfterRestart],
  );

  useEffect(() => {
    if (screen?.kind !== "restarting" || screen.via !== "http") return;
    const previousStartedAt = screen.previousStartedAt ?? null;
    let cancelled = false;
    let timer: number | null = null;
    const pollStartedAt = Date.now();
    let downSeen = false;
    const poll = async () => {
      if (cancelled) return;
      const elapsed = Date.now() - pollStartedAt;
      if (elapsed > 30_000) {
        setScreen({
          kind: "restart-error",
          message: "等待服务恢复超时。请确认服务已重新启动后再刷新页面。",
        });
        return;
      }
      let healthy = false;
      let startedAt: string | null = null;
      try {
        const response = await fetch("/api/v1/health", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (response.ok) {
          const body = (await response.json().catch(() => null)) as {
            service?: string;
            status?: string;
            startedAt?: unknown;
          } | null;
          if (body?.service === "domain-dashboard" && body?.status === "ok") {
            healthy = true;
            startedAt = typeof body.startedAt === "string" ? body.startedAt : null;
          }
        }
      } catch {
        healthy = false;
      }
      if (cancelled) return;
      const next = resolveRestartPollState({
        healthy,
        startedAt,
        previousStartedAt,
        downSeen,
        elapsedMs: elapsed,
      });
      downSeen = next.downSeen;
      if (next.reload) {
        reloadPage();
        return;
      }
      timer = window.setTimeout(() => void poll(), 500);
    };
    timer = window.setTimeout(() => void poll(), 400);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [screen, reloadPage]);

  const confirmActionSync = useCallback(
    (force?: boolean) => {
      void confirmAction(force ?? false);
    },
    [confirmAction],
  );

  return {
    capabilities,
    dialog,
    screen,
    requestAction,
    closeDialog,
    confirmAction: confirmActionSync,
    reloadPage,
    dismissScreen,
  };
}

interface ActionCopy {
  title: string;
  subtitle: string;
  heading: string;
  impact: string;
  confirmLabel: string;
  busyLabel: string;
  forceLabel: string;
  alertClass: string;
  icon: IconName;
}

const ACTION_COPY: Record<LifecycleMenuAction, ActionCopy> = {
  quit: {
    title: "退出应用？",
    subtitle: "将关闭窗口并停止本地服务。",
    heading: "将退出应用",
    impact: "关闭窗口前会先停止本地服务；未保存的输入不会保留，已保存的数据不受影响。",
    confirmLabel: "退出应用",
    busyLabel: "正在退出…",
    forceLabel: "仍然退出",
    alertClass: "alert-warning",
    icon: "power",
  },
  stop: {
    title: "停止服务？",
    subtitle: "停止本机服务后，页面将无法继续访问，直到重新启动服务。",
    heading: "将停止本机服务",
    impact: "页面会断开连接并显示已停止状态；未保存的输入不会保留，已保存的数据不受影响。",
    confirmLabel: "停止服务",
    busyLabel: "正在停止…",
    forceLabel: "仍然停止",
    alertClass: "alert-warning",
    icon: "square",
  },
  restart: {
    title: "重启服务？",
    subtitle: "服务将在短暂断开后恢复，页面会自动重新加载。",
    heading: "将重启本机服务",
    impact: "页面会在服务恢复后自动刷新；未保存的输入不会保留，已保存的数据不受影响。",
    confirmLabel: "重启服务",
    busyLabel: "正在重启…",
    forceLabel: "仍然重启",
    alertClass: "alert-info",
    icon: "rotate",
  },
};

function busySummary(details: LifecycleBusyDetails): string {
  const parts: string[] = [];
  if (details.activeSyncRun) parts.push("1 个同步任务");
  if (details.activeBatches > 0) parts.push(`${details.activeBatches} 个名称服务器批次`);
  if (details.runningOperations > 0) {
    parts.push(`${details.runningOperations} 个名称服务器变更操作`);
  }
  return parts.join("、");
}

export function AppLifecycleDialog({
  dialog,
  onClose,
  onConfirm,
}: {
  dialog: LifecycleDialogState | null;
  onClose: () => void;
  onConfirm: (force: boolean) => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const action = dialog?.action ?? "stop";
  const copy = ACTION_COPY[action];
  const busy = dialog?.busy ?? false;
  const busyDetails = dialog?.busyDetails ?? null;
  const force = busyDetails !== null;
  const error = dialog?.error ?? null;

  useEffect(() => {
    if (busyDetails) cancelRef.current?.focus();
  }, [busyDetails]);

  return (
    <Dialog
      open={dialog !== null}
      onClose={busy ? () => undefined : onClose}
      title={copy.title}
      subtitle={copy.subtitle}
      width={480}
      initialFocusRef={cancelRef}
      footer={
        <>
          <button
            ref={cancelRef}
            className="btn btn-ghost"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy}
            onClick={() => onConfirm(force)}
          >
            {busy ? copy.busyLabel : force ? copy.forceLabel : copy.confirmLabel}
          </button>
        </>
      }
    >
      {dialog ? (
        <div className="lifecycle-dialog-body">
          {busyDetails ? (
            <div className="alert alert-warning" role="alert">
              <Icon name="alert" size={16} />
              <div>
                <strong>仍有运行中的任务</strong>
                <div>
                  当前有 {busySummary(busyDetails)}
                  。继续会中断这些任务；已保存的数据不受影响，名称服务器变更在重启后可能需要检查中断结果。
                </div>
              </div>
            </div>
          ) : (
            <div className={`alert ${copy.alertClass}`}>
              <Icon name={copy.icon} size={16} />
              <div>
                <strong>{copy.heading}</strong>
                <div>{copy.impact}</div>
              </div>
            </div>
          )}
          {error ? (
            <div className="inline-error" role="alert">
              <Icon name="alert" size={15} />
              <span>{error}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}

export function AppLifecycleScreen({
  screen,
  onReload,
  onDismiss,
}: {
  screen: LifecycleScreenState;
  onReload: () => void;
  onDismiss: () => void;
}) {
  const primaryActionRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (screen.kind === "restart-error") primaryActionRef.current?.focus();
  }, [screen.kind]);
  let content: { icon: IconName; busy: boolean; title: string; description: string };
  if (screen.kind === "stopped") {
    content = {
      icon: "square",
      busy: false,
      title: "服务已停止",
      description: "本机服务已停止，可关闭此页面。需要继续使用时，请重新启动本地服务后刷新页面。",
    };
  } else if (screen.kind === "quitting") {
    content = {
      icon: "loader",
      busy: true,
      title: "正在退出应用…",
      description: "正在停止本地服务并关闭窗口。",
    };
  } else if (screen.kind === "restarting") {
    content = {
      icon: "loader",
      busy: true,
      title: "正在重启服务…",
      description: "服务正在重新启动，恢复后将自动刷新页面。",
    };
  } else {
    content = {
      icon: "alert",
      busy: false,
      title: "服务恢复未确认",
      description: screen.message,
    };
  }

  return (
    <div className="login-shell">
      <main className="login-card lifecycle-card" role="status" aria-live="polite">
        <div className="login-brand">
          <span className="brand-mark" aria-hidden="true">
            D
          </span>
          <div>
            <strong>Domain Dashboard</strong>
            <span>本地域名控制台</span>
          </div>
        </div>
        <span className={`lifecycle-status-icon ${content.busy ? "is-busy" : ""}`}>
          <Icon name={content.icon} size={20} className={content.busy ? "spin" : undefined} />
        </span>
        <h1>{content.title}</h1>
        <p className="login-sub">{content.description}</p>
        {screen.kind === "restart-error" ? (
          <div className="lifecycle-actions">
            <button
              ref={primaryActionRef}
              className="btn btn-primary"
              type="button"
              onClick={onReload}
            >
              重新加载页面
            </button>
            <button className="btn btn-secondary" type="button" onClick={onDismiss}>
              返回应用
            </button>
          </div>
        ) : screen.kind === "stopped" ? (
          <div className="lifecycle-actions">
            <button className="btn btn-primary" type="button" onClick={onReload}>
              刷新页面
            </button>
          </div>
        ) : null}
      </main>
    </div>
  );
}
