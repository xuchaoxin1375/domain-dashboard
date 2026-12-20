import {
  MAX_WHOIS_BATCH,
  type WhoisBatchItem,
  type WhoisItemStatus,
  type WhoisLookupResult,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { ApiError } from "../api/client.js";
import {
  useCreateWhoisJob,
  useCurrentWhoisJob,
  useExportWhoisJob,
  useRetryWhoisJob,
  useWhoisJob,
  useWhoisLookup,
} from "../api/queries.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { LineNumberedTextarea } from "../components/LineNumberedTextarea.js";
import { PageHeader } from "../components/PageHeader.js";
import { useToast } from "../components/ToastProvider.js";
import { WhoisDetailDrawer } from "../components/WhoisDetailDrawer.js";
import { WhoisDetails } from "../components/WhoisDetails.js";
import { WhoisHistoryPanel } from "../components/WhoisHistoryPanel.js";
import { WhoisJobProgress } from "../components/WhoisJobProgress.js";
import { WhoisResultTable } from "../components/WhoisResultTable.js";
import { WHOIS_STATUS_LABELS } from "../components/WhoisStatusBadge.js";
import { Icon } from "../lib/icons.js";
import {
  useWhoisResultTablePrefs,
  WHOIS_OPTIONAL_COLUMNS,
  WHOIS_RESULT_COLUMNS,
} from "../lib/table-prefs.js";

type Mode = "batch" | "single" | "history";
type View = "compose" | "job";
type StatusFilter = "all" | WhoisItemStatus;
const MODES: Mode[] = ["batch", "single", "history"];

const FILTER_VALUES: StatusFilter[] = [
  "all",
  "registered",
  "not_registered",
  "timeout",
  "failed",
  "invalid",
];

function parseDomainLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function filterLabel(value: StatusFilter): string {
  return value === "all" ? "全部" : WHOIS_STATUS_LABELS[value];
}

function activeJobIdFromError(error: ApiError): string | null {
  if (error.code !== "WHOIS_JOB_ACTIVE") return null;
  if (!error.details || typeof error.details !== "object" || !("jobId" in error.details)) {
    return null;
  }
  const jobId = (error.details as { jobId?: unknown }).jobId;
  return typeof jobId === "string" && jobId.length > 0 ? jobId : null;
}

function readInitialState(search: string): { mode: Mode; singleDraft: string; batchDraft: string } {
  const params = new URLSearchParams(search);
  const single = params.get("domain")?.trim() ?? "";
  const batchDraft = (params.get("domains") ?? "")
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
  if (params.get("tab") === "history" || params.get("historyJob")) {
    return { mode: "history", singleDraft: single, batchDraft };
  }
  if (single && !batchDraft) return { mode: "single", singleDraft: single, batchDraft: "" };
  return { mode: "batch", singleDraft: single, batchDraft };
}

function draftParamsKey(search: string): string {
  const params = new URLSearchParams(search);
  return `${params.get("domain") ?? ""}\u0000${params.get("domains") ?? ""}`;
}

export function WhoisToolPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [initial] = useState(() => readInitialState(location.search));
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [batchDraft, setBatchDraft] = useState(initial.batchDraft);
  const [singleDraft, setSingleDraft] = useState(initial.singleDraft);
  const [singleResult, setSingleResult] = useState<WhoisLookupResult | null>(null);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [singlePending, setSinglePending] = useState(false);
  const [detailItem, setDetailItem] = useState<WhoisBatchItem | null>(null);
  const [batchComposeNonce, setBatchComposeNonce] = useState(0);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const lookupMutation = useWhoisLookup();
  const lastSearchRef = useRef(location.search);
  const lastDraftParamsRef = useRef(draftParamsKey(location.search));
  const initialSingleFocusRef = useRef(initial.mode === "single" && Boolean(initial.singleDraft));
  const batchTabId = useId();
  const singleTabId = useId();
  const historyTabId = useId();
  const batchPanelId = useId();
  const singlePanelId = useId();
  const historyPanelId = useId();
  const singleInputId = useId();
  const singleErrorId = useId();

  useEffect(() => {
    if (!initialSingleFocusRef.current) return undefined;
    initialSingleFocusRef.current = false;
    const frame = window.requestAnimationFrame(() => singleInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (lastSearchRef.current === location.search) return;
    lastSearchRef.current = location.search;
    const key = draftParamsKey(location.search);
    if (key === lastDraftParamsRef.current) return;
    lastDraftParamsRef.current = key;
    const next = readInitialState(location.search);
    if (next.mode === "single" && next.singleDraft) {
      setMode("single");
      setSingleDraft(next.singleDraft);
      setSingleResult(null);
      setSingleError(null);
      return;
    }
    if (next.batchDraft && next.mode === "batch") {
      setMode("batch");
      setBatchDraft(next.batchDraft);
      return;
    }
    setMode(next.mode);
  }, [location.search]);

  function searchForMode(next: Mode): string {
    const params = new URLSearchParams(location.search);
    params.delete("historyJob");
    if (next === "history") params.set("tab", "history");
    else params.delete("tab");
    const search = params.toString();
    return search ? `?${search}` : "";
  }

  function selectMode(next: Mode) {
    setMode(next);
    setDetailItem(null);
    navigate({ pathname: location.pathname, search: searchForMode(next) }, { replace: true });
  }

  function backfillDomains(domains: string[]) {
    setBatchDraft(domains.join("\n"));
    setMode("batch");
    setBatchComposeNonce((value) => value + 1);
    lastDraftParamsRef.current = draftParamsKey("");
    navigate({ pathname: location.pathname, search: "" }, { replace: true });
  }

  async function runSingleLookup(refresh: boolean) {
    if (singlePending) return;
    const value = singleDraft.trim();
    if (!value) {
      setSingleError("请输入一个域名。");
      singleInputRef.current?.focus();
      return;
    }
    setSingleError(null);
    if (!refresh) setSingleResult(null);
    setSinglePending(true);
    try {
      const result = await lookupMutation.mutateAsync({ domain: value, refresh });
      setSingleResult(result);
    } catch (error) {
      setSingleError(errorMessage(error, "查询失败，请稍后重试。"));
    } finally {
      setSinglePending(false);
    }
  }

  function openInSingle(domain: string) {
    setDetailItem(null);
    setSingleDraft(domain);
    setSingleResult(null);
    setSingleError(null);
    setMode("single");
    navigate(
      { pathname: location.pathname, search: `?domain=${encodeURIComponent(domain)}` },
      { replace: true },
    );
    window.setTimeout(() => singleInputRef.current?.focus(), 60);
  }

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = MODES.indexOf(mode);
    let nextIndex = currentIndex;
    if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + MODES.length) % MODES.length;
    else if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % MODES.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = MODES.length - 1;
    const next = MODES[nextIndex];
    if (!next) return;
    selectMode(next);
    const id = next === "batch" ? batchTabId : next === "single" ? singleTabId : historyTabId;
    window.requestAnimationFrame(() => document.getElementById(id)?.focus());
  }

  return (
    <div className="page">
      <PageHeader
        title="注册局查询"
        description="RDAP 优先、WHOIS 回退查询注册局公开数据；查询历史保存在本地数据库，不保存原始响应。"
        meta={
          <>
            <span className="mock-pill">
              <i />
              查询历史已保存
            </span>
            <span>RDAP 优先 · WHOIS 回退</span>
            <span>结果缓存 1 小时 · 最多 1000 条</span>
            <span>并发数读取设置</span>
          </>
        }
      />

      <div
        className="import-tabs"
        role="tablist"
        aria-label="注册局查询方式"
        style={{ marginBottom: 16 }}
      >
        <button
          id={batchTabId}
          className="import-tab"
          type="button"
          role="tab"
          aria-selected={mode === "batch"}
          aria-controls={batchPanelId}
          tabIndex={mode === "batch" ? 0 : -1}
          onClick={() => selectMode("batch")}
          onKeyDown={handleTabKeyDown}
        >
          批量查询
        </button>
        <button
          id={singleTabId}
          className="import-tab"
          type="button"
          role="tab"
          aria-selected={mode === "single"}
          aria-controls={singlePanelId}
          tabIndex={mode === "single" ? 0 : -1}
          onClick={() => selectMode("single")}
          onKeyDown={handleTabKeyDown}
        >
          单域名查询
        </button>
        <button
          id={historyTabId}
          className="import-tab"
          type="button"
          role="tab"
          aria-selected={mode === "history"}
          aria-controls={historyPanelId}
          tabIndex={mode === "history" ? 0 : -1}
          onClick={() => selectMode("history")}
          onKeyDown={handleTabKeyDown}
        >
          查询历史
        </button>
      </div>

      <div id={batchPanelId} role="tabpanel" aria-labelledby={batchTabId} hidden={mode !== "batch"}>
        <BatchWhoisPanel
          draft={batchDraft}
          onDraftChange={setBatchDraft}
          onOpenDetail={setDetailItem}
          activeDomain={detailItem?.domain ?? null}
          composeNonce={batchComposeNonce}
        />
      </div>

      <div
        id={singlePanelId}
        role="tabpanel"
        aria-labelledby={singleTabId}
        hidden={mode !== "single"}
      >
        <div style={{ display: "grid", gap: 16 }}>
          <section className="card">
            <div className="card-body import-body">
              <div className="callout">
                输入单个域名或 URL，查询注册局公开数据；可查看完整字段、EPP 状态说明、名称服务器与
                IP、DNSSEC DS 记录、查询尝试路径与原始响应。
              </div>
              <form
                style={{ display: "grid", gap: 12 }}
                onSubmit={(event) => {
                  event.preventDefault();
                  void runSingleLookup(false);
                }}
              >
                <div className="field">
                  <label className="field-label" htmlFor={singleInputId}>
                    域名
                  </label>
                  <input
                    ref={singleInputRef}
                    id={singleInputId}
                    type="text"
                    value={singleDraft}
                    placeholder="example.com 或 https://www.example.org/path"
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={Boolean(singleError)}
                    aria-describedby={singleError ? singleErrorId : undefined}
                    onChange={(event) => {
                      setSingleDraft(event.target.value);
                      if (singleError) setSingleError(null);
                    }}
                  />
                  {singleError ? (
                    <span className="field-error" id={singleErrorId} role="alert">
                      {singleError}
                    </span>
                  ) : (
                    <span className="field-help">支持粘贴 URL；自动清理并归一化为可注册域名。</span>
                  )}
                </div>
                <div className="panel-actions" style={{ marginTop: 0 }}>
                  <button className="btn btn-primary" type="submit" disabled={singlePending}>
                    <Icon
                      name={singlePending ? "loader" : "search"}
                      size={14}
                      className={singlePending ? "spin" : undefined}
                    />
                    {singlePending ? "查询中…" : "查询"}
                  </button>
                </div>
              </form>
            </div>
          </section>

          {singlePending && !singleResult ? (
            <div className="callout" role="status">
              <Icon name="loader" size={14} className="spin" /> 正在查询注册局数据…
            </div>
          ) : null}
          {singlePending && singleResult ? (
            <div className="callout" role="status">
              <Icon name="loader" size={14} className="spin" /> 正在重新查询 {singleResult.domain}…
            </div>
          ) : null}
          {singleError ? (
            <div className="alert alert-danger" role="alert">
              <Icon name="alertCircle" size={16} />
              <div>
                <strong>查询请求失败</strong>
                <br />
                {singleError}
                <div style={{ marginTop: 8 }}>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={singlePending}
                    onClick={() => void runSingleLookup(false)}
                  >
                    <Icon name="refresh" size={13} /> 重试
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          {singleResult ? (
            <section className="card">
              <div className="card-header">
                <div>
                  <div className="card-title mono">{singleResult.domain}</div>
                  <div className="card-subtitle">单域名查询结果</div>
                </div>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={singlePending}
                  onClick={() => void runSingleLookup(true)}
                >
                  <Icon
                    name={singlePending ? "loader" : "refresh"}
                    size={14}
                    className={singlePending ? "spin" : undefined}
                  />
                  {singlePending ? "查询中…" : "重新查询"}
                </button>
              </div>
              <div className="card-body">
                <WhoisDetails result={singleResult} raw={singleResult.raw} />
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <div
        id={historyPanelId}
        role="tabpanel"
        aria-labelledby={historyTabId}
        hidden={mode !== "history"}
      >
        {mode === "history" ? (
          <WhoisHistoryPanel
            onBackfillDomains={backfillDomains}
            onOpenInSingle={openInSingle}
            onGoBatch={() => selectMode("batch")}
          />
        ) : null}
      </div>

      <WhoisDetailDrawer
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onOpenInSingle={openInSingle}
      />
    </div>
  );
}

function BatchWhoisPanel({
  draft,
  onDraftChange,
  onOpenDetail,
  activeDomain,
  composeNonce,
}: {
  draft: string;
  onDraftChange: (value: string) => void;
  onOpenDetail: (item: WhoisBatchItem) => void;
  activeDomain: string | null;
  composeNonce: number;
}) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const inputId = useId();
  const errorId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastComposeNonceRef = useRef(composeNonce);
  const skipAutoResumeRef = useRef(false);
  const [view, setView] = useState<View>("compose");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayTriggerRef = useRef<HTMLButtonElement>(null);
  const prefs = useWhoisResultTablePrefs();

  const currentQuery = useCurrentWhoisJob(true);
  const jobQuery = useWhoisJob(view === "job" ? jobId : null, view === "job");
  const createMutation = useCreateWhoisJob();
  const retryMutation = useRetryWhoisJob();
  const exportMutation = useExportWhoisJob();
  const job = view === "job" ? (jobQuery.data ?? null) : null;
  const nonEmptyLines = useMemo(() => parseDomainLines(draft), [draft]);
  const overLimit = nonEmptyLines.length > MAX_WHOIS_BATCH;
  const latestCompletedJob =
    job?.status === "completed"
      ? job
      : currentQuery.data?.job?.status === "completed"
        ? currentQuery.data.job
        : null;

  useEffect(() => {
    if (lastComposeNonceRef.current === composeNonce) return;
    lastComposeNonceRef.current = composeNonce;
    skipAutoResumeRef.current = true;
    setView("compose");
    setJobId(null);
    setFormError(null);
    setNotice(null);
    setStatusFilter("all");
    setDisplayOpen(false);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }, [composeNonce]);

  useEffect(() => {
    if (view !== "compose" || jobId !== null) return;
    if (skipAutoResumeRef.current) return;
    const active = currentQuery.data?.job;
    if (active?.status !== "running") return;
    queryClient.setQueryData(["whois-job", active.id], active);
    setJobId(active.id);
    setView("job");
    setNotice("已有注册局查询任务进行中，完成后可再发起新查询。");
  }, [view, jobId, currentQuery.data, queryClient]);

  useEffect(() => {
    if (!jobQuery.data) return;
    queryClient.setQueryData(["whois-job-current"], { job: jobQuery.data });
  }, [jobQuery.data, queryClient]);

  useEffect(() => {
    if (view !== "job" || !jobQuery.error) return;
    if (jobQuery.error instanceof ApiError && jobQuery.error.code === "NOT_FOUND") {
      setView("compose");
      setJobId(null);
      setStatusFilter("all");
      setNotice("任务已失效，可能服务已重启或已有新任务替换。请重新创建查询。");
      void queryClient.invalidateQueries({ queryKey: ["whois-job-current"] });
    }
  }, [view, jobQuery.error, queryClient]);

  async function startJob() {
    if (createMutation.isPending) return;
    if (nonEmptyLines.length === 0) {
      setFormError("请至少输入一个域名。");
      textareaRef.current?.focus();
      return;
    }
    if (nonEmptyLines.length > MAX_WHOIS_BATCH) {
      setFormError(`最多一次查询 ${MAX_WHOIS_BATCH} 个域名，请分批查询。`);
      textareaRef.current?.focus();
      return;
    }
    setFormError(null);
    setNotice(null);
    try {
      const created = await createMutation.mutateAsync(nonEmptyLines);
      queryClient.setQueryData(["whois-job", created.id], created);
      queryClient.setQueryData(["whois-job-current"], { job: created });
      setJobId(created.id);
      setStatusFilter("all");
      setDisplayOpen(false);
      setView("job");
    } catch (error) {
      const activeId = error instanceof ApiError ? activeJobIdFromError(error) : null;
      if (activeId) {
        setFormError(null);
        setJobId(activeId);
        setStatusFilter("all");
        setView("job");
        setNotice("已有注册局查询任务进行中，已切换到当前任务。");
        void queryClient.invalidateQueries({ queryKey: ["whois-job-current"] });
      } else {
        setFormError(errorMessage(error, "创建查询任务失败，请稍后重试。"));
      }
    }
  }

  async function retryJob() {
    if (!job || retryMutation.isPending) return;
    setNotice(null);
    try {
      const updated = await retryMutation.mutateAsync(job.id);
      queryClient.setQueryData(["whois-job", updated.id], updated);
      queryClient.setQueryData(["whois-job-current"], { job: updated });
      setStatusFilter("all");
      notify("ok", "已开始重试失败项", "仅重新查询失败与超时的域名。");
    } catch (error) {
      notify("bad", "重试失败", errorMessage(error, "请稍后重试。"));
      void jobQuery.refetch();
    }
  }

  async function exportCsv() {
    if (!job || exportMutation.isPending) return;
    try {
      const { filename } = await exportMutation.mutateAsync(job.id);
      notify("ok", "已导出注册局查询结果", filename);
    } catch (error) {
      notify("bad", "导出失败", errorMessage(error, "请稍后重试。"));
    }
  }

  function startNewQuery() {
    if (job?.status === "completed") {
      queryClient.setQueryData(["whois-job-current"], { job });
    }
    setView("compose");
    setJobId(null);
    onDraftChange("");
    setFormError(null);
    setNotice(null);
    setStatusFilter("all");
    setDisplayOpen(false);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function showLatestResult() {
    if (!latestCompletedJob) return;
    setNotice(null);
    setStatusFilter("all");
    queryClient.setQueryData(["whois-job", latestCompletedJob.id], latestCompletedJob);
    setJobId(latestCompletedJob.id);
    setView("job");
  }

  const retryableCount = job
    ? job.items.filter((item) => item.status === "failed" || item.status === "timeout").length
    : 0;
  const filterCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: job?.items.length ?? 0,
      queued: 0,
      running: 0,
      registered: 0,
      not_registered: 0,
      invalid: 0,
      timeout: 0,
      failed: 0,
    };
    for (const item of job?.items ?? []) counts[item.status] += 1;
    return counts;
  }, [job]);
  const filteredItems = useMemo(() => {
    if (!job) return [];
    return statusFilter === "all"
      ? job.items
      : job.items.filter((item) => item.status === statusFilter);
  }, [job, statusFilter]);

  if (view === "compose") {
    return (
      <section className="card">
        <div className="card-body import-body">
          {notice ? (
            <div className="alert alert-info" role="status">
              <Icon name="info" size={16} />
              <div>{notice}</div>
            </div>
          ) : null}
          <div className="callout">
            每行一个域名，支持粘贴 URL；自动清理并去重为可注册域名，最多一次查询 {MAX_WHOIS_BATCH}{" "}
            个。格式无效的行会保留并标记为“无效域名”。
          </div>
          <div className="field">
            <label className="field-label" htmlFor={inputId}>
              域名清单
            </label>
            <LineNumberedTextarea
              id={inputId}
              value={draft}
              onChange={(value) => {
                onDraftChange(value);
                if (formError) setFormError(null);
              }}
              placeholder={"example.com\nhttps://www.example.org/path"}
              rows={12}
              textareaRef={textareaRef}
            />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span className="field-help" aria-live="polite">
              非空行 {nonEmptyLines.length} / {MAX_WHOIS_BATCH}
              {overLimit ? " · 已超过上限，请删减后再开始查询" : ""}
            </span>
            {latestCompletedJob ? (
              <button className="btn btn-secondary btn-sm" type="button" onClick={showLatestResult}>
                <Icon name="clock" size={13} /> 查看上次结果（{latestCompletedJob.summary.total}{" "}
                条）
              </button>
            ) : null}
          </div>
          {overLimit || formError ? (
            <div className="inline-error" id={errorId} role="alert">
              <Icon name="alert" size={15} />
              <span>
                {overLimit ? `最多一次查询 ${MAX_WHOIS_BATCH} 个域名，请分批查询。` : formError}
              </span>
            </div>
          ) : null}
          {currentQuery.isError ? (
            <div className="inline-error" role="alert">
              <Icon name="alert" size={15} />
              <span>无法读取当前任务状态，仍可创建新的查询。</span>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => void currentQuery.refetch()}
              >
                重试读取
              </button>
            </div>
          ) : null}
          <div className="panel-actions" style={{ marginTop: 0 }}>
            <button
              className="btn btn-primary"
              type="button"
              disabled={createMutation.isPending}
              onClick={() => void startJob()}
            >
              <Icon
                name={createMutation.isPending ? "loader" : "search"}
                size={14}
                className={createMutation.isPending ? "spin" : undefined}
              />
              {createMutation.isPending ? "正在创建任务…" : "开始查询"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const running = job?.status === "running";

  return (
    <div className="import-body">
      {notice && running ? (
        <div className="alert alert-info" role="status">
          <Icon name="info" size={16} />
          <div>{notice}</div>
        </div>
      ) : null}
      {jobQuery.isError &&
      !(jobQuery.error instanceof ApiError && jobQuery.error.code === "NOT_FOUND") ? (
        <div className="alert alert-danger" role="alert">
          <Icon name="alertCircle" size={16} />
          <div>
            <strong>任务读取失败</strong>
            <br />
            {errorMessage(jobQuery.error, "请稍后重试。")}
            <div style={{ marginTop: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => void jobQuery.refetch()}
              >
                <Icon name="refresh" size={13} /> 重试读取
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {!job && jobQuery.isPending ? (
        <div className="callout">
          <Icon name="loader" size={14} className="spin" /> 正在读取任务…
        </div>
      ) : null}
      {job ? (
        <>
          <WhoisJobProgress job={job} />

          <div className="toolbar-card" style={{ marginBottom: 0 }}>
            <div className="toolbar">
              <label className="bucket-select">
                <span className="sr-only">按状态筛选注册局查询结果</span>
                <select
                  className="select"
                  aria-label="按状态筛选注册局查询结果"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  style={{ width: 180 }}
                >
                  {FILTER_VALUES.map((value) => (
                    <option key={value} value={value}>
                      {filterLabel(value)}（{filterCounts[value]}）
                    </option>
                  ))}
                </select>
              </label>
              <span className="field-help">
                共 {job.summary.total} 条，当前显示 {filteredItems.length} 条
              </span>
              <button
                ref={displayTriggerRef}
                className="btn btn-secondary"
                type="button"
                aria-haspopup="dialog"
                aria-expanded={displayOpen}
                onClick={() => setDisplayOpen((value) => !value)}
              >
                <Icon name="columns" size={15} /> 显示选项
              </button>
              <div className="toolbar-spacer" />
              {job.status === "completed" && retryableCount > 0 ? (
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={retryMutation.isPending}
                  onClick={() => void retryJob()}
                >
                  <Icon name="refresh" size={14} /> 重试失败项（{retryableCount}）
                </button>
              ) : null}
              <button
                className="btn btn-secondary"
                type="button"
                disabled={running}
                title={running ? "任务完成后才能新建查询" : undefined}
                onClick={startNewQuery}
              >
                <Icon name="plus" size={14} /> 新建查询
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={running || exportMutation.isPending}
                title={running ? "任务完成后才能导出 CSV" : undefined}
                onClick={() => void exportCsv()}
              >
                <Icon name="fileDown" size={14} />{" "}
                {exportMutation.isPending ? "正在导出…" : "导出 CSV"}
              </button>
            </div>
            {running ? (
              <p className="field-help" style={{ marginTop: 8 }}>
                任务运行中，完成后可重试失败项、导出 CSV 或新建查询；离开页面不会停止任务。
              </p>
            ) : null}
            {displayOpen ? (
              <DisplayPanel
                prefs={prefs}
                columns={WHOIS_RESULT_COLUMNS}
                optionalColumns={WHOIS_OPTIONAL_COLUMNS}
                anchorRef={displayTriggerRef}
                onClose={() => setDisplayOpen(false)}
              />
            ) : null}
          </div>

          {filteredItems.length === 0 ? (
            <div className="import-empty">
              <p>当前筛选没有域名记录。</p>
              {statusFilter !== "all" ? (
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => setStatusFilter("all")}
                >
                  清除筛选
                </button>
              ) : null}
            </div>
          ) : (
            <WhoisResultTable
              items={filteredItems}
              prefs={prefs}
              activeDomain={activeDomain}
              onOpen={onOpenDetail}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
