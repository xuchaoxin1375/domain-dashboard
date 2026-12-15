import type { SyncRun } from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApiError, cancelSyncRun, createSyncRun } from "../api/client.js";
import { useCurrentSyncRun } from "../api/queries.js";
import { formatDuration } from "../lib/format.js";
import { syncSkipBreakdown } from "../lib/sync-runs.js";
import { useToast } from "./ToastProvider.js";

const DISMISSED_KEY = "domain-dashboard.sync-run-dismissed";
const SKIP_FRESH_KEY = "domain-dashboard.sync-skip-fresh-minutes";
const MAX_SKIP_FRESH_MINUTES = 1440;

function readSkipFreshMinutes(): number {
  try {
    const value = Number(localStorage.getItem(SKIP_FRESH_KEY) ?? "0");
    if (!Number.isFinite(value)) return 0;
    return Math.min(MAX_SKIP_FRESH_MINUTES, Math.max(0, Math.round(value)));
  } catch {
    return 0;
  }
}

interface SyncRunContextValue {
  run: SyncRun | null;
  starting: boolean;
  cancelling: boolean;
  skipFreshMinutes: number;
  setSkipFreshMinutes: (value: number) => void;
  start: (accountIds?: string[]) => Promise<SyncRun | null>;
  cancel: () => Promise<void>;
  dismiss: () => void;
  dismissedRunId: string | null;
}

const SyncRunContext = createContext<SyncRunContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "请稍后重试。";
}

function terminalNotice(run: SyncRun): {
  kind: "ok" | "bad" | "info";
  title: string;
  message: string;
} {
  const { succeeded, failed, cancelled, skipped, total } = run.summary;
  const start = Date.parse(run.startedAt ?? run.createdAt);
  const end = run.finishedAt ? Date.parse(run.finishedAt) : Date.now();
  const duration = formatDuration(Math.max(0, end - start));
  const domains = run.items.reduce(
    (sum, item) => sum + (item.status === "succeeded" ? (item.domainCount ?? 0) : 0),
    0,
  );
  const skippedText = syncSkipBreakdown(run);
  if (run.status === "completed" && succeeded === 0 && skipped === total) {
    return {
      kind: "info",
      title: "全部账号已跳过",
      message: `${skippedText} · 耗时 ${duration}`,
    };
  }
  if (run.status === "completed") {
    return {
      kind: "ok",
      title:
        skipped > 0
          ? `同步完成：${succeeded} 成功，${skipped} 跳过`
          : `同步完成：${succeeded}/${total} 个账号`,
      message: [
        skippedText,
        succeeded > 0 ? `成功账号刷新 ${domains.toLocaleString("zh-CN")} 个域名` : null,
        `耗时 ${duration}`,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  }
  if (run.status === "partial") {
    return {
      kind: "bad",
      title: `同步部分完成：${succeeded} 成功，${failed} 失败${skipped > 0 ? `，${skipped} 跳过` : ""}`,
      message: `失败账号已保留在同步结果中，可查看原因并重试。${skippedText ? ` ${skippedText}。` : ""}耗时 ${duration}`,
    };
  }
  if (run.status === "failed") {
    return {
      kind: "bad",
      title: "同步失败",
      message: `${failed} 个账号均未同步成功，已保留失败原因与重试入口。${skippedText ? ` ${skippedText}。` : ""}耗时 ${duration}`,
    };
  }
  return {
    kind: "info",
    title: "同步已取消",
    message: `已完成 ${succeeded} 个账号${failed > 0 ? `，${failed} 个失败` : ""}${cancelled > 0 ? `，${cancelled} 个已取消` : ""}${skipped > 0 ? `，${skipped} 个跳过` : ""} · 耗时 ${duration}`,
  };
}

export function SyncRunProvider({ children }: { children: ReactNode }) {
  const query = useCurrentSyncRun();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [skipFreshMinutes, setSkipFreshMinutesState] = useState(readSkipFreshMinutes);
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(DISMISSED_KEY);
    } catch {
      return null;
    }
  });
  const run = query.data?.run ?? null;
  const startingRef = useRef(false);
  const cancellingRef = useRef(false);
  const previousRef = useRef<{
    id: string;
    status: SyncRun["status"];
    completed: number;
  } | null>(null);

  const invalidateData = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["domains"] });
    void queryClient.invalidateQueries({ queryKey: ["stats"] });
  }, [queryClient]);

  useEffect(() => {
    const previous = previousRef.current;
    if (!run) {
      previousRef.current = null;
      return;
    }
    const completed =
      run.summary.succeeded + run.summary.failed + run.summary.cancelled + run.summary.skipped;
    if (!previous) {
      previousRef.current = { id: run.id, status: run.status, completed };
      return;
    }
    if (previous.id !== run.id) {
      previousRef.current = { id: run.id, status: run.status, completed };
      return;
    }
    if (
      previous.status === "running" &&
      run.status === "running" &&
      completed > previous.completed
    ) {
      invalidateData();
    }
    if (previous.status === "running" && run.status !== "running") {
      invalidateData();
      const notice = terminalNotice(run);
      notify(notice.kind, notice.title, notice.message);
    }
    previousRef.current = { id: run.id, status: run.status, completed };
  }, [run, invalidateData, notify]);

  const setSkipFreshMinutes = useCallback((value: number) => {
    const next = Math.min(
      MAX_SKIP_FRESH_MINUTES,
      Math.max(0, Math.round(Number.isFinite(value) ? value : 0)),
    );
    setSkipFreshMinutesState(next);
    try {
      localStorage.setItem(SKIP_FRESH_KEY, String(next));
    } catch {
      /* storage unavailable */
    }
  }, []);

  const start = useCallback(
    async (accountIds?: string[]): Promise<SyncRun | null> => {
      if (startingRef.current) return null;
      startingRef.current = true;
      setStarting(true);
      try {
        const next = await createSyncRun(accountIds, accountIds ? 0 : skipFreshMinutes);
        queryClient.setQueryData(["sync-run", "current"], { run: next });
        setDismissedRunId(null);
        try {
          sessionStorage.removeItem(DISMISSED_KEY);
        } catch {
          /* storage unavailable */
        }
        return next;
      } catch (error) {
        notify("bad", "无法开始同步", errorMessage(error));
        if (error instanceof ApiError && error.code === "SYNC_RUN_ACTIVE") {
          void queryClient.invalidateQueries({ queryKey: ["sync-run", "current"] });
        }
        return null;
      } finally {
        startingRef.current = false;
        setStarting(false);
      }
    },
    [notify, queryClient, skipFreshMinutes],
  );

  const cancel = useCallback(async () => {
    if (cancellingRef.current) return;
    const current =
      queryClient.getQueryData<{ run: SyncRun | null }>(["sync-run", "current"])?.run ?? null;
    if (current?.status !== "running") return;
    cancellingRef.current = true;
    setCancelling(true);
    try {
      const updated = await cancelSyncRun(current.id);
      queryClient.setQueryData(["sync-run", "current"], { run: updated });
    } catch (error) {
      notify("bad", "取消同步失败", errorMessage(error));
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  }, [notify, queryClient]);

  const dismiss = useCallback(() => {
    const current =
      queryClient.getQueryData<{ run: SyncRun | null }>(["sync-run", "current"])?.run ?? null;
    if (!current) return;
    setDismissedRunId(current.id);
    try {
      sessionStorage.setItem(DISMISSED_KEY, current.id);
    } catch {
      /* storage unavailable */
    }
  }, [queryClient]);

  const value = useMemo<SyncRunContextValue>(
    () => ({
      run,
      starting,
      cancelling,
      skipFreshMinutes,
      setSkipFreshMinutes,
      start,
      cancel,
      dismiss,
      dismissedRunId,
    }),
    [
      run,
      starting,
      cancelling,
      skipFreshMinutes,
      setSkipFreshMinutes,
      start,
      cancel,
      dismiss,
      dismissedRunId,
    ],
  );

  return <SyncRunContext.Provider value={value}>{children}</SyncRunContext.Provider>;
}

export function useSyncRunContext(): SyncRunContextValue {
  const value = useContext(SyncRunContext);
  if (!value) throw new Error("useSyncRunContext must be used inside SyncRunProvider");
  return value;
}
