import {
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  MAX_NAMESERVER_SELECTION,
  type OperationItem,
  type OperationStatus,
  type OperationSummary,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, advanceNameserverBatch } from "../api/client.js";
import {
  useNameserverBatch,
  useResumeNameserverBatch,
  useSettings,
  useStopNameserverBatch,
} from "../api/queries.js";
import { BatchStatusBadge } from "../components/BatchStatusBadge.js";
import { Dialog } from "../components/Dialog.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { useToast } from "../components/ToastProvider.js";
import { formatClockTime, formatDateTime, formatDuration } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import {
  addOperationSummaries,
  BATCH_PAUSE_LABELS,
  BATCH_STATUS_CLASS,
  batchErrorMessage,
  batchPosition,
  childBatchStatus,
  estimateBatchRemainingMs,
  formatOperationItemError,
  isBatchActive,
  isBatchOperationStale,
  isBatchResumable,
  isBatchTerminal,
  isOperationDriverActive,
  OPERATION_STATUS_LABELS,
  summarizeOperationItems,
} from "../lib/nameserver-batches.js";

const EMPTY_SUMMARY: OperationSummary = {
  total: 0,
  succeeded: 0,
  failed: 0,
  unknown: 0,
  skipped: 0,
};
type ResultFilter = "all" | "failed" | "unknown" | "skipped";

function ChildStatusBadge({ status }: { status: OperationStatus | null }) {
  if (!status) {
    return (
      <span className="status status-unknown">
        <span className="status-dot" />
        未开始
      </span>
    );
  }
  const mapped = childBatchStatus(status);
  return (
    <span className={`status ${BATCH_STATUS_CLASS[mapped]}`}>
      <span className="status-dot" />
      {OPERATION_STATUS_LABELS[status]}
    </span>
  );
}

function ResultState({ status }: { status: OperationItem["status"] }) {
  const icon =
    status === "succeeded"
      ? "checkCircle"
      : status === "failed"
        ? "xCircle"
        : status === "unknown"
          ? "alertCircle"
          : status === "skipped"
            ? "minus"
            : "loader";
  const className =
    status === "succeeded"
      ? "ok"
      : status === "failed"
        ? "bad"
        : status === "unknown"
          ? "unknown"
          : status === "skipped"
            ? "skipped"
            : "running";
  const label =
    status === "succeeded"
      ? "成功"
      : status === "failed"
        ? "失败"
        : status === "unknown"
          ? "未知"
          : status === "skipped"
            ? "未执行"
            : status === "queued"
              ? "排队中"
              : "执行中";
  return (
    <span className={`result-state ${className}`}>
      <Icon name={icon} size={13} className={status === "running" ? "spin" : undefined} />
      {label}
    </span>
  );
}

export function NameserverBatchPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const settingsQuery = useSettings();
  const batchQuery = useNameserverBatch(id ?? null);
  const resumeMutation = useResumeNameserverBatch();
  const stopMutation = useStopNameserverBatch();
  const batch = batchQuery.data;
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const [advancing, setAdvancing] = useState(false);
  const [advanceError, setAdvanceError] = useState("");
  const [actionError, setActionError] = useState("");
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const [resultPage, setResultPage] = useState(1);
  const [resultPageSizeOverride, setResultPageSizeOverride] = useState<ListPageSize | null>(null);
  const resultPageSize = resultPageSizeOverride ?? defaultListPageSize;
  const lastDriveKey = useRef<string | null>(null);

  const currentOperation =
    batch?.currentOperation && batch.currentOperation.id === batch.currentOperationId
      ? batch.currentOperation
      : null;
  const currentStatus = currentOperation?.status ?? null;

  const drive = useCallback(async () => {
    if (!id) return;
    setAdvancing(true);
    setAdvanceError("");
    try {
      await advanceNameserverBatch(id);
      await queryClient.invalidateQueries({ queryKey: ["nameserver-batch", id] });
      await queryClient.invalidateQueries({ queryKey: ["nameserver-batches"] });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      if (code === "BATCH_APPLY_FAILED" || code === "BATCH_NOT_ADVANCEABLE") {
        setAdvanceError("");
      } else {
        setAdvanceError(batchErrorMessage(error, "推进批次失败，请稍后重试。"));
      }
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ["nameserver-batch", id] }),
        queryClient.invalidateQueries({ queryKey: ["nameserver-batches"] }),
      ]);
    } finally {
      setAdvancing(false);
    }
  }, [id, queryClient]);

  const driveKey =
    batch && isBatchActive(batch.status)
      ? `${batch.status}:${batch.currentOperationId ?? "none"}:${currentStatus ?? "none"}`
      : null;

  useEffect(() => {
    if (!driveKey) return;
    if (currentStatus === "queued" || currentStatus === "running") return;
    if (lastDriveKey.current === driveKey) return;
    lastDriveKey.current = driveKey;
    void drive();
  }, [driveKey, currentStatus, drive]);

  const resultItems = useMemo(() => {
    if (!batch) return [] as Array<OperationItem & { batchIndex: number }>;
    const items: Array<OperationItem & { batchIndex: number }> = [];
    for (const entry of batch.batches) {
      for (const item of entry.operation?.items ?? []) {
        items.push({ ...item, batchIndex: entry.index });
      }
    }
    const currentIndex = batch.currentBatchIndex ?? batch.nextBatchIndex;
    for (const item of batch.currentOperation?.items ?? []) {
      items.push({ ...item, batchIndex: currentIndex });
    }
    return items;
  }, [batch]);

  const retryableCount = resultItems.filter(
    (item) => item.status === "failed" || item.status === "unknown" || item.status === "skipped",
  ).length;
  const filteredItems = useMemo(() => {
    if (resultFilter === "all") return resultItems;
    return resultItems.filter((item) => item.status === resultFilter);
  }, [resultItems, resultFilter]);
  const resultTotalPages = Math.max(1, Math.ceil(filteredItems.length / resultPageSize));
  const resultPageSafe = Math.min(resultPage, resultTotalPages);
  const resultPageItems = filteredItems.slice(
    (resultPageSafe - 1) * resultPageSize,
    resultPageSafe * resultPageSize,
  );

  useEffect(() => {
    if (resultPage > resultTotalPages) setResultPage(resultTotalPages);
  }, [resultPage, resultTotalPages]);

  const activeStatus = batch ? isBatchActive(batch.status) : false;
  const [now, setNow] = useState(() => Date.now());
  const lastFetchedAt = batchQuery.dataUpdatedAt;
  useEffect(() => {
    if (!activeStatus) return;
    setNow(Math.max(Date.now(), lastFetchedAt));
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeStatus, lastFetchedAt]);

  if (batchQuery.isPending || settingsQuery.isPending) {
    return <LoadingScreen label="正在加载批次详情…" />;
  }

  if (!batch) {
    const notFound = batchQuery.error instanceof ApiError && batchQuery.error.code === "NOT_FOUND";
    return (
      <div className="error-state">
        <span className="error-icon">
          <Icon name="alertCircle" size={20} />
        </span>
        <h3>{notFound ? "批次不存在" : "批次详情加载失败"}</h3>
        <p>
          {notFound
            ? "该批次可能已被删除，或链接中的批次 ID 不正确。"
            : "本地数据库暂时不可读，重试不会修改已有批次。"}
        </p>
        <div className="wizard-footer-actions">
          <Link className="btn btn-secondary" to="/nameservers/batches">
            返回批次历史
          </Link>
          {notFound ? null : (
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => void batchQuery.refetch()}
            >
              <Icon name="refresh" size={15} /> 重试
            </button>
          )}
        </div>
      </div>
    );
  }

  const currentSummary = currentOperation
    ? summarizeOperationItems(currentOperation.items)
    : EMPTY_SUMMARY;
  const liveSummary = addOperationSummaries(batch.summary, currentSummary);
  const liveProcessed = Math.min(
    batch.totalDomains,
    batch.processedDomains +
      currentSummary.succeeded +
      currentSummary.failed +
      currentSummary.unknown,
  );

  const percent = (() => {
    if (batch.totalDomains === 0) return 0;
    return Math.min(100, Math.round((liveProcessed / batch.totalDomains) * 100));
  })();
  const active = isBatchActive(batch.status);
  const resumable = isBatchResumable(batch.status);
  const terminal = isBatchTerminal(batch.status);
  const unprocessed = Math.max(0, batch.totalDomains - liveProcessed);
  const pageTitle = active ? "批次执行" : "批次详情";
  const currentOperationStatus = currentOperation?.status ?? batch.currentOperationStatus;
  const driverActive = isOperationDriverActive(currentOperationStatus);
  const waitingForAdvance = batch.status === "running" && !driverActive;
  const currentBatchIndex = Math.max(
    0,
    Math.min(batch.currentBatchIndex ?? batch.nextBatchIndex, Math.max(0, batch.totalBatches - 1)),
  );
  const currentBatchDomainCount = Math.max(
    0,
    Math.min(batch.batchSize, batch.totalDomains - currentBatchIndex * batch.batchSize),
  );
  const currentBatchItems = currentOperation?.items ?? [];
  const runningItem = currentBatchItems.find((item) => item.status === "running");
  const currentBatchTerminal = currentBatchItems.filter((item) =>
    ["succeeded", "failed", "unknown", "skipped"].includes(item.status),
  ).length;
  const remainingBatches = Math.max(0, batch.totalBatches - batch.nextBatchIndex);
  const nextBatchNumber = batch.nextBatchIndex + 1;
  const elapsedStart = currentOperation?.startedAt ?? batch.startedAt;
  const elapsedEnd = currentOperation?.finishedAt
    ? new Date(currentOperation.finishedAt).getTime()
    : now;
  const elapsedStartMs = elapsedStart ? new Date(elapsedStart).getTime() : Number.NaN;
  const elapsedMs =
    active && Number.isFinite(elapsedStartMs) && Number.isFinite(elapsedEnd)
      ? Math.max(0, elapsedEnd - elapsedStartMs)
      : null;
  const etaMs =
    active && driverActive
      ? estimateBatchRemainingMs({
          totalDomains: batch.totalDomains,
          processedDomains: liveProcessed,
          operation: currentOperation,
          now,
        })
      : null;
  const staleOperation =
    active && driverActive && isBatchOperationStale(currentOperation?.startedAt, now);

  const planRows = Array.from({ length: batch.totalBatches }, (_, index) => {
    const entry = batch.batches.find((item) => item.index === index);
    const isCurrent = batch.currentOperationId !== null && batch.currentBatchIndex === index;
    const operation = entry?.operation ?? (isCurrent ? batch.currentOperation : null);
    const status = entry?.status ?? operation?.status ?? null;
    const summary =
      entry?.summary ??
      (isCurrent && operation ? summarizeOperationItems(operation.items) : EMPTY_SUMMARY);
    const domainCount = Math.min(batch.batchSize, batch.totalDomains - index * batch.batchSize);
    return { index, entry, operation, status, summary, domainCount, isCurrent };
  });

  async function handleResume() {
    if (!batch) return;
    setActionError("");
    try {
      await resumeMutation.mutateAsync(batch.id);
      lastDriveKey.current = null;
      setAdvanceError("");
      notify("ok", "已继续批次", "正在推进剩余批次…");
    } catch (error) {
      setActionError(batchErrorMessage(error, "继续批次失败，请稍后重试。"));
    }
  }

  async function handleStop() {
    if (!batch) return;
    setActionError("");
    try {
      await stopMutation.mutateAsync(batch.id);
      setConfirmStopOpen(false);
      notify("ok", "已停止后续批次", "当前批完成后不会自动开始下一批。");
    } catch (error) {
      setActionError(batchErrorMessage(error, "停止批次失败，请稍后重试。"));
    }
  }

  function retryAdvance() {
    lastDriveKey.current = null;
    void drive();
  }

  function retryFailed() {
    const ids = resultItems
      .filter(
        (item) =>
          item.status === "failed" || item.status === "unknown" || item.status === "skipped",
      )
      .map((item) => item.domainId)
      .filter((value): value is string => Boolean(value));
    if (ids.length === 0) return;
    const limited = ids.slice(0, MAX_NAMESERVER_SELECTION);
    const query = limited.map(encodeURIComponent).join(",");
    if (ids.length > MAX_NAMESERVER_SELECTION) {
      notify(
        "info",
        "未成功项超过单次选择上限",
        `已带入前 ${MAX_NAMESERVER_SELECTION} 个；其余请分次重试。`,
      );
    }
    navigate(`/nameservers/change?domains=${query}`);
  }

  return (
    <>
      <PageHeader
        title={pageTitle}
        description={`批次 ${batch.id}`}
        actions={
          <>
            <Link className="btn btn-secondary" to="/nameservers/batches">
              <Icon name="arrowLeft" size={15} /> 批次历史
            </Link>
            <Link className="btn btn-secondary" to="/nameservers/change">
              <Icon name="plus" size={15} /> 新建变更
            </Link>
          </>
        }
        meta={
          <>
            <BatchStatusBadge status={batch.status} />
            <span>创建于 {formatDateTime(batch.createdAt)}</span>
            <span>
              每批 {batch.batchSize} 个，共 {batch.totalBatches} 批
            </span>
          </>
        }
      />

      {batchQuery.isError ? (
        <div className="alert alert-warning" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={16} />
          <div>
            <strong>无法刷新批次进度</strong>
            <br />
            上次成功更新于 {formatClockTime(batchQuery.dataUpdatedAt)}
            ；当前显示的可能不是最新状态。
            <div style={{ marginTop: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={batchQuery.isFetching}
                onClick={() => void batchQuery.refetch()}
              >
                <Icon name="refresh" size={13} /> {batchQuery.isFetching ? "正在重试…" : "立即重试"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {batch.status === "paused" ? (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={16} />
          <div>
            <strong>{batch.pauseCode ? BATCH_PAUSE_LABELS[batch.pauseCode] : "批次已暂停"}</strong>
            <br />
            {batch.pauseMessage ?? "批次已暂停，确认后可以继续剩余批次。"}
            <div className="meta-line" style={{ marginTop: 4 }}>
              已暂停：成功 {batch.summary.succeeded}，失败 {batch.summary.failed}，未知{" "}
              {batch.summary.unknown}，未执行 {unprocessed}。
            </div>
            {batch.pauseCode === "apply_failed" ? (
              <div className="meta-line" style={{ marginTop: 4 }}>
                继续剩余批次将从第 {nextBatchNumber} 批重新提交。
              </div>
            ) : remainingBatches > 0 ? (
              <div className="meta-line" style={{ marginTop: 4 }}>
                继续剩余批次将从第 {nextBatchNumber} 批开始（剩余 {remainingBatches} 批）； 未成功的{" "}
                {retryableCount} 个域名不会随继续自动重试，请用“重试未成功项”补跑。
              </div>
            ) : retryableCount > 0 ? (
              <div className="meta-line" style={{ marginTop: 4 }}>
                当前没有剩余批次；未成功的 {retryableCount} 个域名请用“重试未成功项”补跑。
              </div>
            ) : (
              <div className="meta-line" style={{ marginTop: 4 }}>
                当前没有剩余批次。
              </div>
            )}
            {batch.pauseCode === "auth" ? (
              <div style={{ marginTop: 8 }}>
                <Link className="btn btn-secondary btn-sm" to="/accounts">
                  打开账号页检查凭据
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {terminal ? (
        <div
          className={`alert ${batch.status === "completed" ? "alert-success" : "alert-warning"}`}
          style={{ marginBottom: 16 }}
        >
          <Icon name={batch.status === "completed" ? "checkCircle" : "info"} size={16} />
          <div>
            <strong>
              {batch.status === "completed"
                ? "全部批次已完成"
                : batch.status === "partial"
                  ? "批次已结束，部分成功"
                  : "批次已结束，没有成功项"}
            </strong>
            <br />
            成功 {batch.summary.succeeded}，失败 {batch.summary.failed}，未知{" "}
            {batch.summary.unknown}
            {unprocessed > 0 ? `，未执行 ${unprocessed}` : ""}。
          </div>
        </div>
      ) : null}

      {batch.stopRequested && active ? (
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          <Icon name="info" size={16} />
          <div>
            <strong>已请求停止</strong>
            <br />
            当前批完成后不会自动开始下一批；之后可在批次历史中继续。
          </div>
        </div>
      ) : null}

      <section className="wizard-card" style={{ marginBottom: 16 }}>
        <div className="wizard-card-head">
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div>
              <h2 className="wizard-card-title">执行进度</h2>
              <p className="wizard-card-sub">
                {batchPosition(batch)} · 已处理 {liveProcessed} / {batch.totalDomains}
              </p>
            </div>
            <BatchStatusBadge status={batch.status} />
          </div>
        </div>
        <div className="wizard-card-body">
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`已处理 ${liveProcessed} / ${batch.totalDomains} 个域名`}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
          <div className="progress-meta">
            <span>
              {batch.finishedAt
                ? `完成于 ${formatDateTime(batch.finishedAt)}`
                : batch.startedAt
                  ? `开始于 ${formatDateTime(batch.startedAt)}`
                  : "尚未开始"}
              {elapsedMs !== null ? ` · 当前批已用 ${formatDuration(elapsedMs)}` : ""}
            </span>
            <span>
              {percent}% · 更新于 {formatClockTime(batchQuery.dataUpdatedAt)}
            </span>
          </div>
          <div className="summary-strip" style={{ margin: "16px 0 0" }}>
            <div className="summary-item">
              <strong>{batch.totalDomains}</strong> 个域名
            </div>
            <div className="summary-item">
              <strong>{liveProcessed}</strong> 已处理
            </div>
            <div className="summary-item">
              <strong>{liveSummary.succeeded}</strong> 成功
            </div>
            <div className="summary-item">
              <strong>{liveSummary.failed}</strong> 失败
            </div>
            <div className="summary-item">
              <strong>{liveSummary.unknown}</strong> 未知
            </div>
            <div className="summary-item">
              <strong>{unprocessed}</strong> 未处理
            </div>
          </div>
          {active ? (
            <div className="callout" style={{ marginTop: 12 }} role="status" aria-live="polite">
              <Icon
                name={waitingForAdvance ? "clock" : "loader"}
                size={14}
                className={waitingForAdvance ? undefined : "spin"}
              />
              <div>
                {waitingForAdvance ? (
                  currentOperationStatus ? (
                    "当前批已在服务端完成，正在归档并准备下一批…"
                  ) : (
                    "正在准备下一批…"
                  )
                ) : (
                  <>
                    正在处理{" "}
                    <strong className="mono">
                      {runningItem
                        ? runningItem.domainName
                        : currentOperationStatus === "queued"
                          ? "当前批提交中"
                          : "等待下一个域名"}
                    </strong>
                    {" · "}当前批 {currentBatchTerminal} / {currentBatchDomainCount}
                    {" · "}剩余 {unprocessed} 个
                    {etaMs !== null
                      ? ` · 预计还需约 ${formatDuration(etaMs)}（按当前速度估算）`
                      : ""}
                  </>
                )}
              </div>
            </div>
          ) : null}
          {staleOperation ? (
            <div className="alert alert-warning" role="status" style={{ marginTop: 12 }}>
              <Icon name="alert" size={16} />
              <div>
                <strong>当前批已持续超过 15 分钟</strong>
                <br />
                任务可能仍在服务端执行；页面会继续尝试更新进度，也可以刷新查看最新状态。
                <div style={{ marginTop: 8 }}>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={batchQuery.isFetching}
                    onClick={() => void batchQuery.refetch()}
                  >
                    <Icon name="refresh" size={13} /> 刷新进度
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          <p className="meta-line" style={{ marginTop: 12 }}>
            <Icon name="info" size={14} />{" "}
            {active
              ? "当前批会在服务端继续；关闭页面后，剩余批次需要回到本页继续。"
              : resumable
                ? "当前没有运行中的批次；继续后会从剩余域名重新预览并执行。"
                : "批次已结束；逐域名结果和批次历史会保留。"}
          </p>
          {advanceError ? (
            <div className="inline-error" style={{ marginTop: 10 }}>
              <Icon name="alert" size={15} />
              <span>{advanceError}</span>
              <button className="btn-link" type="button" onClick={retryAdvance}>
                重试推进
              </button>
            </div>
          ) : null}
          {actionError ? (
            <div className="inline-error" style={{ marginTop: 10 }}>
              <Icon name="alert" size={15} />
              <span>{actionError}</span>
            </div>
          ) : null}
        </div>
        <div className="wizard-card-footer">
          <span className="meta-line">
            {active
              ? advancing
                ? "正在推进批次…"
                : "真实账号约每 2 秒处理 1 个域名；页面保持打开时自动推进，关闭后当前批继续。"
              : resumable
                ? "确认注册商状态后继续剩余批次。"
                : "批次已结束，可以发起新的变更。"}
          </span>
          <div className="wizard-footer-actions">
            {retryableCount > 0 ? (
              <button className="btn btn-secondary" type="button" onClick={retryFailed}>
                <Icon name="rotate" size={14} /> 重试未成功项（{retryableCount}）
              </button>
            ) : null}
            {resumable ? (
              <button
                className="btn btn-primary"
                type="button"
                disabled={resumeMutation.isPending}
                onClick={() => void handleResume()}
              >
                {resumeMutation.isPending ? (
                  <>
                    <Icon name="loader" size={14} className="spin" /> 正在继续…
                  </>
                ) : (
                  <>
                    继续剩余批次 <Icon name="arrowRight" size={15} />
                  </>
                )}
              </button>
            ) : null}
            {active ? (
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => setConfirmStopOpen(true)}
              >
                停止后续批次
              </button>
            ) : null}
            {terminal ? (
              <Link className="btn btn-primary" to="/nameservers/change">
                发起新的变更 <Icon name="arrowRight" size={15} />
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      <div className="section-head">
        <div>
          <h2 className="section-title">批次进度</h2>
          <p className="section-sub">已完成的批次保留逐域名结果；未开始的批次会在本页继续推进。</p>
        </div>
        <span className="toolbar-count">
          目标 NS：<span className="mono">{batch.targetNameservers.join(", ")}</span>
        </span>
      </div>

      <div className="table-card" style={{ marginBottom: 16 }}>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable */}
        <section className="table-scroll" tabIndex={0} aria-label="批次子任务列表，可横向滚动">
          <table className="data-table" style={{ minWidth: 790 }}>
            <colgroup>
              <col style={{ width: 100 }} />
              <col style={{ width: 130 }} />
              <col style={{ width: 110 }} />
              <col style={{ width: 130 }} />
              <col style={{ width: 170 }} />
              <col style={{ width: 120 }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">批次</th>
                <th scope="col">状态</th>
                <th scope="col">域名数</th>
                <th scope="col">成功</th>
                <th scope="col">失败 / 未知 / 未执行</th>
                <th scope="col">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {planRows.map((row) => (
                <tr key={row.index} className={row.isCurrent ? "is-active" : undefined}>
                  <td>
                    <strong className="mono">
                      {row.index + 1} / {batch.totalBatches}
                    </strong>
                  </td>
                  <td>
                    <ChildStatusBadge status={row.status} />
                  </td>
                  <td className="mono">{row.domainCount}</td>
                  <td className="mono">{row.summary.succeeded}</td>
                  <td>
                    <span className="batch-counts">
                      <span className="bad">{row.summary.failed}</span>
                      <span className="unknown">{row.summary.unknown}</span>
                      <span className="subtle">{row.summary.skipped}</span>
                    </span>
                  </td>
                  <td>
                    {row.operation ? (
                      <a className="btn-link" href="#batch-results">
                        查看结果
                      </a>
                    ) : row.isCurrent ? (
                      <span className="subtle">当前批次</span>
                    ) : (
                      <span className="subtle">未开始</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <div id="batch-results" className="section-head">
        <div>
          <h2 className="section-title">逐域名结果</h2>
          <p className="section-sub">
            合并已归档批次与当前批的逐域名结果；未知表示写入后回读未通过，需要人工核对；未执行表示因限流或认证失败提前停止而未尝试。
          </p>
        </div>
        <span className="toolbar-count">
          共 {resultItems.length} 条 · 失败/未知/未执行 {retryableCount} 条
        </span>
      </div>

      <div className="toolbar-card">
        <div className="toolbar">
          <fieldset className="filter-tabs">
            <legend className="sr-only">逐域名结果筛选</legend>
            {(
              [
                ["all", "全部"],
                ["failed", "仅失败"],
                ["unknown", "仅未知"],
                ["skipped", "未执行"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                className={`btn btn-sm ${resultFilter === value ? "btn-primary" : "btn-secondary"}`}
                type="button"
                aria-pressed={resultFilter === value}
                onClick={() => {
                  setResultFilter(value);
                  setResultPage(1);
                }}
              >
                {label}
              </button>
            ))}
          </fieldset>
          <div className="toolbar-spacer" />
          <span className="toolbar-count">
            显示 {filteredItems.length === 0 ? 0 : (resultPageSafe - 1) * resultPageSize + 1}–
            {Math.min(resultPageSafe * resultPageSize, filteredItems.length)} 条，共{" "}
            {filteredItems.length} 条
          </span>
        </div>
      </div>

      {resultItems.length === 0 ? (
        <div className="empty-state" style={{ minHeight: 160 }}>
          <span className="empty-icon">
            <Icon name="network" size={20} />
          </span>
          <h3>暂无逐域名结果</h3>
          <p>当前批提交后会显示每个域名的写入和回读结果。</p>
        </div>
      ) : (
        <div className="table-card">
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable */}
          <section className="table-scroll" tabIndex={0} aria-label="逐域名结果，可横向滚动">
            <table className="data-table result-table" style={{ minWidth: 880 }}>
              <colgroup>
                <col style={{ width: 230 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 260 }} />
                <col style={{ width: 260 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">域名</th>
                  <th scope="col">批次</th>
                  <th scope="col">结果</th>
                  <th scope="col">读回 NS</th>
                  <th scope="col">错误</th>
                </tr>
              </thead>
              <tbody>
                {resultPageItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <code>{item.domainName}</code>
                    </td>
                    <td className="mono">第 {item.batchIndex + 1} 批</td>
                    <td>
                      <ResultState status={item.status} />
                    </td>
                    <td>
                      <div className="diff-ns">
                        {item.readback?.nameservers.map((host) => (
                          <span key={host}>{host}</span>
                        )) ?? <span className="subtle">—</span>}
                      </div>
                    </td>
                    <td>
                      <div className="result-error" title={formatOperationItemError(item)}>
                        {formatOperationItemError(item)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <div className="table-footer">
            <span>
              第 {resultPageSafe} / {resultTotalPages} 页
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <label className="page-size">
                每页
                <select
                  className="select"
                  value={resultPageSize}
                  onChange={(event) => {
                    const next = parseListPageSize(event.target.value);
                    if (!next) return;
                    setResultPageSizeOverride(next);
                    setResultPage(1);
                  }}
                >
                  {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <nav className="pagination" aria-label="逐域名结果分页">
                <button
                  className="page-btn"
                  type="button"
                  aria-label="上一页"
                  disabled={resultPageSafe <= 1}
                  onClick={() => setResultPage(resultPageSafe - 1)}
                >
                  <Icon name="chevronLeft" size={13} />
                </button>
                <button
                  className="page-btn"
                  type="button"
                  aria-label="下一页"
                  disabled={resultPageSafe >= resultTotalPages}
                  onClick={() => setResultPage(resultPageSafe + 1)}
                >
                  <Icon name="chevronRight" size={13} />
                </button>
              </nav>
            </div>
          </div>
        </div>
      )}

      <p className="meta-line" style={{ marginTop: 12 }}>
        <Icon name="shield" size={14} /> 同一时间只允许一个活动批次；批次历史默认保留，
        不会自动清理。
      </p>

      <Dialog
        open={confirmStopOpen}
        onClose={() => setConfirmStopOpen(false)}
        title="停止后续批次"
        subtitle="停止后当前批次仍会在后台执行，未开始的批次不再推进。可在批次历史中继续。"
        width={520}
        footer={
          <>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => setConfirmStopOpen(false)}
            >
              取消
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={stopMutation.isPending}
              onClick={() => void handleStop()}
            >
              {stopMutation.isPending ? (
                <>
                  <Icon name="loader" size={14} className="spin" /> 正在停止…
                </>
              ) : (
                "确定停止"
              )}
            </button>
          </>
        }
      >
        <div className="form-stack">
          <p>
            当前批次：<strong>{batchPosition(batch)}</strong>，已处理 {liveProcessed} /{" "}
            {batch.totalDomains} 个域名。
          </p>
          <div className="callout">
            <Icon name="info" size={14} />{" "}
            停止只影响后续批次；已经提交的当前批会继续执行并在本页显示结果。
          </div>
        </div>
      </Dialog>
    </>
  );
}
