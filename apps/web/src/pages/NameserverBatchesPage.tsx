import {
  LIST_PAGE_SIZE_OPTIONS,
  NAMESERVER_BATCH_STATUSES,
  type NameserverBatchStatusValue,
} from "@domain-dashboard/shared";
import { useEffect, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useNameserverBatches, useResumeNameserverBatch, useSettings } from "../api/queries.js";
import { BatchStatusBadge } from "../components/BatchStatusBadge.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { useToast } from "../components/ToastProvider.js";
import { formatClockTime, formatDateTime, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import {
  BATCH_PAUSE_LABELS,
  BATCH_STATUS_CLASS,
  BATCH_STATUS_LABELS,
  batchErrorMessage,
  batchLiveProgress,
  batchProgressPercent,
  isBatchActive,
  isBatchResumable,
  isBatchWaitingForAdvance,
} from "../lib/nameserver-batches.js";

function readStatus(value: string | null): NameserverBatchStatusValue | "" {
  return NAMESERVER_BATCH_STATUSES.includes(value as NameserverBatchStatusValue)
    ? (value as NameserverBatchStatusValue)
    : "";
}

function readPage(value: string | null): number {
  const page = Number(value ?? "1");
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function NameserverBatchesPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const settingsQuery = useSettings();
  const status = readStatus(params.get("status"));
  const requestedPage = readPage(params.get("page"));
  const explicitPageSize = parseListPageSize(params.get("pageSize"));
  const pageSize = explicitPageSize ?? resolveDefaultListPageSize(settingsQuery.data);
  const query = useNameserverBatches(
    {
      status: status || undefined,
      page: requestedPage,
      pageSize,
    },
    { enabled: explicitPageSize !== undefined || !settingsQuery.isPending },
  );
  const resumeMutation = useResumeNameserverBatch();

  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const activeCount = items.filter((batch) => isBatchActive(batch.status)).length;
  const resumableCount = items.filter(
    (batch) => isBatchResumable(batch.status) || isBatchWaitingForAdvance(batch),
  ).length;

  useEffect(() => {
    if (query.data && requestedPage > totalPages && requestedPage !== 1) {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set("page", String(totalPages));
          return next;
        },
        { replace: true },
      );
    }
  }, [query.data, requestedPage, totalPages, setParams]);

  function updateParams(values: Record<string, string | undefined>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (!value) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  }

  async function continueBatch(id: string) {
    try {
      await resumeMutation.mutateAsync(id);
      navigate(`/nameservers/batches/${id}`);
    } catch (error) {
      notify("bad", "无法继续批次", batchErrorMessage(error, "继续批次失败，请稍后重试。"));
    }
  }

  if (query.isPending) return <LoadingScreen label="正在加载批次历史…" />;

  if (query.isError && !query.data) {
    return (
      <div className="error-state">
        <span className="error-icon">
          <Icon name="alertCircle" size={20} />
        </span>
        <h3>批次历史加载失败</h3>
        <p>本地数据库暂时不可读，重试不会修改已有批次。</p>
        <button className="btn btn-primary" type="button" onClick={() => void query.refetch()}>
          <Icon name="refresh" size={15} /> 重试
        </button>
      </div>
    );
  }

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;

  return (
    <>
      <PageHeader
        title="批次历史"
        description="批次进度保存在服务端；关闭页面后当前批会继续，未开始的批次可在详情页继续。"
        actions={
          <>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <Icon name="refresh" size={15} className={query.isFetching ? "spin" : undefined} />{" "}
              {query.isFetching ? "刷新中" : "刷新"}
            </button>
            <Link className="btn btn-primary" to="/nameservers/change">
              <Icon name="plus" size={15} /> 新建名称服务器变更
            </Link>
          </>
        }
        meta={
          <>
            <span className="mock-pill">
              <i />
              服务端批次记录
            </span>
            <span>同一时间只允许一个活动批次</span>
            <span>历史默认保留</span>
          </>
        }
      />

      {query.isError ? (
        <div className="alert alert-warning" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={16} />
          <div>
            <strong>无法刷新批次历史</strong>
            <br />
            上次成功更新于 {formatClockTime(query.dataUpdatedAt)}
            ；当前显示的可能不是最新状态。
            <div style={{ marginTop: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <Icon name="refresh" size={13} /> {query.isFetching ? "正在重试…" : "立即重试"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="summary-strip">
          <div className="summary-item">
            <strong>{total.toLocaleString("zh-CN")}</strong> 个批次
          </div>
          <div className="summary-item">
            <strong>{activeCount}</strong> 个活动批次（本页）
          </div>
          <div className="summary-item">
            <strong>{resumableCount}</strong> 个需要继续（本页）
          </div>
          <div className="summary-item">
            <strong>{items.length}</strong> 条本页显示
          </div>
        </div>
      ) : null}

      <div className="toolbar-card">
        <div className="toolbar">
          <label className="sr-only" htmlFor="batch-status-filter">
            批次状态
          </label>
          <select
            id="batch-status-filter"
            className="select"
            value={status}
            onChange={(event) => updateParams({ status: event.target.value, page: "1" })}
          >
            <option value="">全部状态</option>
            {NAMESERVER_BATCH_STATUSES.map((value) => (
              <option key={value} value={value}>
                {BATCH_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          <div className="toolbar-spacer" />
          <span className="toolbar-count">
            共 {total.toLocaleString("zh-CN")} 个批次
            {status ? `（${BATCH_STATUS_LABELS[status]}）` : ""}
          </span>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon="network"
          title={status ? "没有该状态的批次" : "还没有批次记录"}
          description={
            status
              ? "当前状态筛选没有结果，可以清除筛选查看全部批次。"
              : "完成一次名称服务器变更后会在这里保留进度和结果。"
          }
          action={
            status ? (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => updateParams({ status: undefined, page: "1" })}
              >
                清除筛选
              </button>
            ) : (
              <Link className="btn btn-primary" to="/nameservers/change">
                <Icon name="plus" size={15} /> 新建名称服务器变更
              </Link>
            )
          }
        />
      ) : (
        <div className="table-card">
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable */}
          <section className="table-scroll" tabIndex={0} aria-label="批次历史列表，可横向滚动">
            <table className="data-table batch-table" style={{ minWidth: 1000 }}>
              <colgroup>
                <col style={{ width: 160 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 250 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 170 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">创建时间</th>
                  <th scope="col">状态</th>
                  <th scope="col">目标 NS</th>
                  <th scope="col">域名数</th>
                  <th scope="col">进度</th>
                  <th scope="col">成功 / 失败 / 未知</th>
                  <th scope="col" className="col-actions">
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((batch) => {
                  const live = batchLiveProgress(batch);
                  const percent = batchProgressPercent({
                    processedDomains: live.processed,
                    totalDomains: batch.totalDomains,
                  });
                  const waiting = isBatchWaitingForAdvance(batch);
                  const continuing =
                    resumeMutation.isPending && resumeMutation.variables === batch.id;
                  return (
                    <tr key={batch.id}>
                      <td>
                        <div className="batch-cell-stack">
                          <span>{formatDateTime(batch.createdAt)}</span>
                          <span className="subtle">{relativeTime(batch.createdAt)}</span>
                        </div>
                      </td>
                      <td>
                        <div className="batch-cell-stack">
                          {waiting ? (
                            <span className={`status ${BATCH_STATUS_CLASS.stopped}`}>
                              <span className="status-dot" />
                              待继续
                            </span>
                          ) : (
                            <BatchStatusBadge status={batch.status} />
                          )}
                          {waiting ? (
                            <span className="subtle">当前批已完成，等待打开详情页继续</span>
                          ) : batch.pauseCode ? (
                            <span className="subtle" title={batch.pauseMessage ?? undefined}>
                              {BATCH_PAUSE_LABELS[batch.pauseCode]}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div className="batch-target-ns" title={batch.targetNameservers.join(", ")}>
                          {batch.targetNameservers.join(", ")}
                        </div>
                        <span className="subtle">
                          {batch.totalBatches} 批 · 每批 {batch.batchSize} 个
                        </span>
                      </td>
                      <td className="mono">{batch.totalDomains.toLocaleString("zh-CN")}</td>
                      <td>
                        <div className="batch-progress">
                          <span className="batch-progress-label">
                            {live.processed} / {batch.totalDomains}
                          </span>
                          <div
                            className="progress"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={percent}
                            aria-valuetext={`已处理 ${live.processed} / ${batch.totalDomains} 个域名`}
                          >
                            <span style={{ width: `${percent}%` }} />
                          </div>
                          {live.summary.skipped > 0 ? (
                            <span className="subtle">未执行 {live.summary.skipped}</span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <span className="batch-counts">
                          <span className="ok">{live.summary.succeeded}</span>
                          <span className="bad">{live.summary.failed}</span>
                          <span className="unknown">{live.summary.unknown}</span>
                        </span>
                      </td>
                      <td className="col-actions">
                        <span className="account-actions">
                          <Link
                            className="btn btn-secondary btn-sm"
                            to={`/nameservers/batches/${batch.id}`}
                          >
                            {waiting
                              ? "打开并继续"
                              : isBatchActive(batch.status)
                                ? "查看进度"
                                : "查看详情"}
                          </Link>
                          {isBatchResumable(batch.status) ? (
                            <button
                              className="btn btn-primary btn-sm"
                              type="button"
                              disabled={continuing}
                              onClick={() => void continueBatch(batch.id)}
                            >
                              {continuing ? (
                                <>
                                  <Icon name="loader" size={13} className="spin" /> 继续中
                                </>
                              ) : (
                                "继续"
                              )}
                            </button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <div className="table-footer">
            <span>
              第 {start}–{Math.min(page * pageSize, total)} 条，共 {total.toLocaleString("zh-CN")}{" "}
              个批次
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <label className="page-size">
                每页
                <select
                  className="select"
                  value={pageSize}
                  onChange={(event) => updateParams({ pageSize: event.target.value, page: "1" })}
                >
                  {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <nav className="pagination" aria-label="批次历史分页">
                <button
                  className="page-btn"
                  type="button"
                  aria-label="上一页"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: String(page - 1) })}
                >
                  <Icon name="chevronLeft" size={13} />
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
                  const candidate = Math.max(1, Math.min(totalPages - 4, page - 2)) + index;
                  return candidate <= totalPages ? (
                    <button
                      className="page-btn"
                      type="button"
                      key={candidate}
                      aria-current={candidate === page ? "page" : undefined}
                      onClick={() => updateParams({ page: String(candidate) })}
                    >
                      {candidate}
                    </button>
                  ) : null;
                })}
                <button
                  className="page-btn"
                  type="button"
                  aria-label="下一页"
                  disabled={page >= totalPages}
                  onClick={() => updateParams({ page: String(page + 1) })}
                >
                  <Icon name="chevronRight" size={13} />
                </button>
              </nav>
            </div>
          </div>
        </div>
      )}

      <p className="meta-line" style={{ marginTop: 12 }}>
        <Icon name="info" size={14} /> 批次历史默认保留，不会自动清理。关闭页面只会停止浏览器推进，
        当前批仍在服务端执行。
      </p>
    </>
  );
}
