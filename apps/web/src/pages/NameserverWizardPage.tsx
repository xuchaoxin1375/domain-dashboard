import {
  batchCount,
  type DomainSummary,
  isDnssecRiskCode,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
  type NameserverPlan,
  NORMALIZED_STATUSES,
  type NormalizedStatus,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
  STATUS_LABELS,
} from "@domain-dashboard/shared";
import { useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError, getDomain } from "../api/client.js";
import {
  useAccounts,
  useCreateNameserverBatch,
  useDomains,
  usePlanNameservers,
  useSettings,
} from "../api/queries.js";
import { AccountStatusBadge } from "../components/AccountStatusBadge.js";
import { DomainListPasteDialog } from "../components/DomainListPasteDialog.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { StatusBadge } from "../components/StatusBadge.js";
import { StatusHelpButton } from "../components/StatusHelpButton.js";
import { useToast } from "../components/ToastProvider.js";
import { ColumnResizer } from "../components/table/ColumnResizer.js";
import {
  FillerBodyCell,
  FillerHeaderCell,
  ResizableColgroup,
} from "../components/table/TableParts.js";
import { Icon } from "../lib/icons.js";
import { createIdempotencyKey } from "../lib/ids.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import { batchErrorMessage } from "../lib/nameserver-batches.js";
import { validateTargetNameservers } from "../lib/nameservers.js";
import { type ColumnWidthSpec, tableMinWidth } from "../lib/table-geometry.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { useElementWidth } from "../lib/use-element-width.js";

const PICKER_COMPACT_BREAKPOINT = 780;
const PICKER_SELECT_WIDTH = 44;
const PICKER_COLUMNS_STORAGE_KEY = "domain-dashboard.picker-columns.v1";
type PickerColumnKey =
  "domain" | "status" | "accountStatus" | "provider" | "account" | "nameservers";
interface PickerColumn extends ColumnWidthSpec {
  key: PickerColumnKey;
  label: string;
}
const PICKER_COLUMNS: PickerColumn[] = [
  { key: "domain", label: "域名", width: 260, min: 160, max: 420 },
  { key: "status", label: "域名状态", width: 112, min: 104, max: 160 },
  { key: "accountStatus", label: "账号状态", width: 104, min: 96, max: 140 },
  { key: "provider", label: "注册商", width: 132, min: 120, max: 200 },
  { key: "account", label: "账号", width: 148, min: 120, max: 240 },
  { key: "nameservers", label: "NS", width: 72, min: 64, max: 120 },
];

interface CandidateFilters {
  provider: ProviderId | "";
  accountId: string;
  status: NormalizedStatus | "";
}

const EMPTY_CANDIDATE_FILTERS: CandidateFilters = {
  provider: "",
  accountId: "",
  status: "",
};

const PRESETS = [
  { label: "示例：EdgeHost DNS", hosts: ["ns1.edgehost.net", "ns2.edgehost.net"] },
  {
    label: "示例：Northwind DNS",
    hosts: ["ns1.northwind-dns.com", "ns2.northwind-dns.com", "ns3.northwind-dns.com"],
  },
];

function Stepper({ step }: { step: number }) {
  const labels = ["选择域名", "目标名称服务器", "确认执行计划"];
  return (
    <ol className="stepper" aria-label="变更步骤">
      {labels.map((label, index) => (
        <li
          key={label}
          className={`step ${index + 1 === step ? "active" : ""} ${index + 1 < step ? "done" : ""}`}
          aria-current={index + 1 === step ? "step" : undefined}
        >
          <span className="step-num">
            {index + 1 < step ? <Icon name="check" size={12} /> : index + 1}
          </span>
          <span className="step-label" title={label}>
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function NameserverWizardPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { notify } = useToast();
  const [step, setStep] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set((params.get("domains") ?? "").split(",").filter(Boolean)),
  );
  const [search, setSearch] = useState("");
  const [candidatePage, setCandidatePage] = useState(1);
  const [pickerPageSizeOverride, setPickerPageSizeOverride] = useState<ListPageSize | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [candidateFilters, setCandidateFilters] =
    useState<CandidateFilters>(EMPTY_CANDIDATE_FILTERS);
  const [selectedDetails, setSelectedDetails] = useState<Map<string, DomainSummary>>(
    () => new Map(),
  );
  const [targets, setTargets] = useState<string[]>(["", ""]);
  const [targetErrors, setTargetErrors] = useState<Record<number, string>>({});
  const [generalError, setGeneralError] = useState("");
  const [createError, setCreateError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [dnssecConfirm, setDnssecConfirm] = useState(false);
  const [plan, setPlan] = useState<NameserverPlan | null>(null);
  const [pickerListRef, pickerListWidth] = useElementWidth<HTMLDivElement>();
  const pickerWidths = useColumnWidths(PICKER_COLUMNS_STORAGE_KEY, PICKER_COLUMNS);

  const accountsQuery = useAccounts();
  const settingsQuery = useSettings();
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const pickerPageSize = pickerPageSizeOverride ?? defaultListPageSize;
  const candidatesQuery = useDomains(
    {
      q: search,
      provider: candidateFilters.provider || undefined,
      accountId: candidateFilters.accountId || undefined,
      status: candidateFilters.status || undefined,
      page: candidatePage,
      pageSize: pickerPageSize,
      sort: "name",
      order: "asc",
    },
    { enabled: !settingsQuery.isPending },
  );
  const planMutation = usePlanNameservers();
  const createBatchMutation = useCreateNameserverBatch();

  const accounts = accountsQuery.data?.items ?? [];
  const filterAccounts = candidateFilters.provider
    ? accounts.filter((account) => account.provider === candidateFilters.provider)
    : accounts;
  const hasCandidateFilters = Boolean(
    candidateFilters.provider || candidateFilters.accountId || candidateFilters.status,
  );
  const candidates = candidatesQuery.data?.items ?? [];
  const compactPicker = pickerListWidth > 0 && pickerListWidth <= PICKER_COMPACT_BREAKPOINT;
  const pickerWidthsAreDefault = PICKER_COLUMNS.every(
    (column) => pickerWidths.widths[column.key] === column.width,
  );
  const candidateTotal = candidatesQuery.data?.total ?? 0;
  const candidateTotalPages = Math.max(1, Math.ceil(candidateTotal / pickerPageSize));
  const pickerPage = Math.min(candidatePage, candidateTotalPages);
  const selectedIds = useMemo(() => [...selected], [selected]);
  const missingSelectedIds = useMemo(
    () => selectedIds.filter((id) => !selectedDetails.has(id)),
    [selectedDetails, selectedIds],
  );
  const missingQueries = useQueries({
    queries: missingSelectedIds.map((id) => ({
      queryKey: ["domain", id],
      queryFn: () => getDomain(id),
      staleTime: 30_000,
    })),
  });
  const selectedDomains = useMemo(
    () =>
      selectedIds.flatMap((id) => {
        const domain = selectedDetails.get(id);
        return domain ? [domain] : [];
      }),
    [selectedDetails, selectedIds],
  );
  const detailsLoading = missingQueries.some((query) => query.isPending);
  const detailsError = missingQueries.some((query) => query.isError);
  const selectedCount = selected.size;
  const overLimit = selectedCount > MAX_NAMESERVER_SELECTION;
  const hasLiveSelection = selectedDomains.some((domain) => domain.accountKind === "live");
  const summaryEligible = selectedDomains.filter(
    (domain) => domain.accountMode === "read_write",
  ).length;
  const plannedBatches = batchCount(detailsLoading ? 0 : summaryEligible);
  const overBatch = !detailsLoading && summaryEligible > MAX_NAMESERVER_BATCH;

  useEffect(() => {
    const loaded = missingQueries.flatMap((query) => (query.data ? [query.data] : []));
    if (loaded.length === 0) return;
    setSelectedDetails((current) => {
      let changed = false;
      const next = new Map(current);
      for (const domain of loaded) {
        if (!next.has(domain.id)) {
          next.set(domain.id, domain);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [missingQueries]);

  useEffect(() => {
    if (selected.size === 0) return;
    setSelectedDetails((current) => {
      let changed = false;
      const next = new Map(current);
      for (const domain of candidates) {
        if (selected.has(domain.id) && !next.has(domain.id)) {
          next.set(domain.id, domain);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [candidates, selected]);

  useEffect(() => {
    if (candidatesQuery.data && candidatePage > candidateTotalPages) {
      setCandidatePage(candidateTotalPages);
    }
  }, [candidatePage, candidatesQuery.data, candidateTotalPages]);

  function toggleSelected(domain: DomainSummary) {
    if (domain.accountMode !== "read_write") return;
    const adding = !selected.has(domain.id);
    setSelected((current) => {
      const next = new Set(current);
      if (adding) next.add(domain.id);
      else next.delete(domain.id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = new Map(current);
      if (adding) next.set(domain.id, domain);
      else next.delete(domain.id);
      return next;
    });
  }

  function removeSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  function clearSelected() {
    setSelected(new Set());
    setSelectedDetails(new Map());
  }

  function applyPastedDomains(
    domains: DomainSummary[],
    { replaceExisting }: { replaceExisting: boolean },
  ) {
    setSelected((current) => {
      const next = replaceExisting ? new Set<string>() : new Set(current);
      for (const domain of domains) next.add(domain.id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = replaceExisting ? new Map<string, DomainSummary>() : new Map(current);
      for (const domain of domains) next.set(domain.id, domain);
      return next;
    });
  }

  function updateCandidateFilter(patch: Partial<CandidateFilters>) {
    setCandidateFilters((current) => {
      const next = { ...current, ...patch };
      if (patch.provider !== undefined && next.accountId) {
        const account = accounts.find((item) => item.id === next.accountId);
        if (!account || (next.provider && account.provider !== next.provider)) {
          next.accountId = "";
        }
      }
      return next;
    });
    setCandidatePage(1);
  }

  function resetCandidateFilters() {
    setCandidateFilters(EMPTY_CANDIDATE_FILTERS);
    setCandidatePage(1);
  }

  function selectAllVisible() {
    const slots = Math.max(0, MAX_NAMESERVER_SELECTION - selectedCount);
    const toAdd = candidates
      .filter((domain) => domain.accountMode === "read_write" && !selected.has(domain.id))
      .slice(0, slots);
    if (toAdd.length === 0) return;
    setSelected((current) => {
      const next = new Set(current);
      for (const domain of toAdd) next.add(domain.id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = new Map(current);
      for (const domain of toAdd) next.set(domain.id, domain);
      return next;
    });
  }

  async function createPlan() {
    const validation = validateTargetNameservers(targets);
    setTargetErrors(validation.errors);
    setGeneralError(validation.general);
    if (validation.general || Object.keys(validation.errors).length > 0) return;
    try {
      const result = await planMutation.mutateAsync({
        domainIds: [...selected],
        targetNameservers: validation.values,
      });
      setPlan(result);
      setConfirm(false);
      setDnssecConfirm(false);
      setCreateError("");
      setStep(3);
    } catch (error) {
      setGeneralError(batchErrorMessage(error, "生成执行计划失败，请稍后重试。"));
    }
  }

  const requiredDnssecRiskCodes = plan
    ? [
        ...new Set(
          plan.items
            .filter((item) => item.eligible)
            .flatMap((item) => item.riskCodes)
            .filter((code) => isDnssecRiskCode(code)),
        ),
      ]
    : [];
  const needsDnssecAck = requiredDnssecRiskCodes.length > 0;

  async function execute() {
    if (!plan || !confirm || (needsDnssecAck && !dnssecConfirm)) return;
    setCreateError("");
    try {
      const batch = await createBatchMutation.mutateAsync({
        input: {
          domainIds: [...selected],
          targetNameservers: plan.targetNameservers,
          ...(requiredDnssecRiskCodes.length > 0
            ? { acknowledgedRiskCodes: requiredDnssecRiskCodes }
            : {}),
        },
        key: createIdempotencyKey(),
      });
      notify("ok", "批次已创建", "正在打开执行详情…");
      navigate(`/nameservers/batches/${batch.id}`);
    } catch (error) {
      setCreateError(batchErrorMessage(error, "创建批次失败，请稍后重试。"));
      if (error instanceof ApiError && error.code === "BATCH_RUN_ACTIVE") {
        notify("bad", "已有活动批次", "请先在批次历史中完成或停止当前批次。");
      }
    }
  }

  return (
    <div>
      <PageHeader
        title="名称服务器变更"
        description="先确认影响，再创建批次执行。真实账号会调用注册商 API 并回读结果。"
        actions={
          <>
            <Link className="btn btn-secondary" to="/nameservers/batches">
              <Icon name="clock" size={15} /> 批次历史
            </Link>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => navigate("/domains")}
            >
              <Icon name="arrowLeft" size={15} /> 返回域名
            </button>
          </>
        }
        meta={
          <>
            <span className="mock-pill">
              <i />
              执行前预览
            </span>
            <span>
              单次最多选择 {MAX_NAMESERVER_SELECTION} 个域名；每 {MAX_NAMESERVER_BATCH} 个一批执行
            </span>
          </>
        }
      />
      <div className="wizard-layout">
        <div className="wizard-main">
          <Stepper step={step} />

          {step === 1 ? (
            <section className="wizard-card wizard-card-picker">
              <div className="wizard-card-head">
                <h2 className="wizard-card-title">选择要变更的域名</h2>
                <p className="wizard-card-sub">
                  只读账号的域名会被禁用；异常状态域名可以选，但会在预览中标记风险。可先按注册商、账号或状态筛选。
                </p>
              </div>
              <div className="wizard-card-body">
                <div className="picker-toolbar">
                  <label className="search-field" style={{ flex: 1, maxWidth: 360 }}>
                    <span className="sr-only">搜索可变更域名</span>
                    <Icon name="search" size={15} />
                    <input
                      type="search"
                      placeholder="搜索域名"
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value);
                        setCandidatePage(1);
                      }}
                    />
                    {search ? (
                      <button
                        className="search-clear"
                        type="button"
                        aria-label="清除搜索"
                        onClick={() => {
                          setSearch("");
                          setCandidatePage(1);
                        }}
                      >
                        <Icon name="x" size={14} />
                      </button>
                    ) : null}
                  </label>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={selectAllVisible}
                  >
                    全选本页可变更
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    title="粘贴或导入域名清单，批量勾选匹配域名"
                    onClick={() => setPasteOpen(true)}
                  >
                    <Icon name="check" size={12} /> 按清单勾选
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={clearSelected}
                    disabled={selectedCount === 0}
                  >
                    <Icon name="x" size={12} /> 清除选择
                  </button>
                  <span className="toolbar-count" style={{ marginLeft: "auto" }}>
                    已选 {selectedCount} / {MAX_NAMESERVER_SELECTION}
                  </span>
                </div>
                <div className="picker-filters">
                  <select
                    className="select"
                    aria-label="按注册商筛选"
                    value={candidateFilters.provider}
                    onChange={(event) =>
                      updateCandidateFilter({ provider: event.target.value as ProviderId | "" })
                    }
                  >
                    <option value="">全部注册商</option>
                    {PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {PROVIDER_LABELS[provider]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    aria-label="按账号筛选"
                    value={candidateFilters.accountId}
                    onChange={(event) => updateCandidateFilter({ accountId: event.target.value })}
                  >
                    <option value="">全部账号</option>
                    {filterAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.label}
                        {account.mode === "read_only" ? "（只读）" : ""}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    aria-label="按标准状态筛选"
                    title="按标准状态筛选"
                    value={candidateFilters.status}
                    onChange={(event) =>
                      updateCandidateFilter({
                        status: event.target.value as NormalizedStatus | "",
                      })
                    }
                  >
                    <option value="">全部标准状态</option>
                    {NORMALIZED_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  {hasCandidateFilters ? (
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={resetCandidateFilters}
                    >
                      <Icon name="rotate" size={13} /> 重置筛选
                    </button>
                  ) : null}
                </div>
                {overLimit ? (
                  <div className="alert alert-danger" style={{ marginBottom: 10 }}>
                    <Icon name="alert" size={15} />
                    <div>
                      <strong>超过单次选择上限</strong>
                      <br />
                      一次最多选择 {MAX_NAMESERVER_SELECTION}{" "}
                      个域名；请先取消部分选择，或分多次导入执行。
                    </div>
                  </div>
                ) : overBatch ? (
                  <div className="callout" style={{ marginBottom: 10 }}>
                    <Icon name="info" size={15} />
                    <div>
                      已选 {summaryEligible} 个可变更域名，将分 {plannedBatches}{" "}
                      批执行；每批执行前都会重新预览。
                    </div>
                  </div>
                ) : null}
                {detailsLoading ? (
                  <div className="callout" style={{ marginBottom: 10 }}>
                    <Icon name="loader" size={14} className="spin" /> 正在读取已选域名…
                  </div>
                ) : null}
                {detailsError ? (
                  <div className="inline-error" style={{ marginBottom: 10 }}>
                    <Icon name="alert" size={15} />
                    <span>部分已选域名无法读取。</span>
                    <button
                      className="btn-link"
                      type="button"
                      onClick={() =>
                        void Promise.all(missingQueries.map((query) => query.refetch()))
                      }
                    >
                      重试读取
                    </button>
                  </div>
                ) : null}
                {candidatesQuery.isPending ? <div className="muted">正在加载域名…</div> : null}
                {candidatesQuery.isError ? (
                  <div className="inline-error" style={{ marginBottom: 10 }}>
                    <Icon name="alertCircle" size={15} />
                    <span>候选域名加载失败。</span>
                    <button
                      className="btn-link"
                      type="button"
                      onClick={() => void candidatesQuery.refetch()}
                    >
                      重试
                    </button>
                  </div>
                ) : null}
                <div className="picker-list" ref={pickerListRef}>
                  {candidates.length === 0 && !candidatesQuery.isPending ? (
                    <div className="muted" style={{ padding: 12 }}>
                      没有匹配的域名。
                      {hasCandidateFilters ? (
                        <button
                          className="btn-link"
                          type="button"
                          onClick={resetCandidateFilters}
                          style={{ marginLeft: 6 }}
                        >
                          清除筛选
                        </button>
                      ) : null}
                    </div>
                  ) : compactPicker ? (
                    <div className="picker-compact">
                      {candidates.map((domain) => {
                        const readOnly = domain.accountMode !== "read_write";
                        const selectedRow = selected.has(domain.id);
                        return (
                          <label
                            className={`picker-compact-row ${readOnly ? "is-disabled" : ""} ${selectedRow ? "is-selected" : ""}`}
                            key={domain.id}
                          >
                            <input
                              className="row-check"
                              type="checkbox"
                              checked={selectedRow}
                              disabled={readOnly}
                              onChange={() => toggleSelected(domain)}
                            />
                            <span className="picker-compact-main">
                              <span className="picker-compact-head">
                                <span className="domain-name" title={domain.name}>
                                  {domain.name}
                                </span>
                              </span>
                              <span className="picker-compact-badges">
                                <StatusBadge
                                  status={domain.statusNorm}
                                  accountBlocked={domain.accountBlocked}
                                  showScope
                                />
                                <AccountStatusBadge
                                  status={domain.accountStatus}
                                  accountBlocked={domain.accountBlocked}
                                  showScope
                                />
                              </span>
                              <span className="picker-compact-meta">
                                <ProviderBadge provider={domain.provider} />
                                <span
                                  className="picker-account-cell"
                                  title={
                                    readOnly
                                      ? `${domain.accountLabel}（账号只读，不能选择）`
                                      : domain.accountLabel
                                  }
                                >
                                  <span className="picker-account-label">
                                    {domain.accountLabel}
                                  </span>
                                  {readOnly ? (
                                    <span className="picker-reason" title="账号只读，不能选择">
                                      只读
                                    </span>
                                  ) : null}
                                </span>
                                <span className="picker-ns-cell">
                                  {domain.nameservers.length} NS
                                </span>
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <section
                      className="table-scroll"
                      // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
                      tabIndex={0}
                      aria-label="候选域名列表，可横向滚动"
                    >
                      <table
                        className="data-table picker-table"
                        style={{
                          minWidth: tableMinWidth(
                            PICKER_COLUMNS,
                            pickerWidths.widths,
                            PICKER_SELECT_WIDTH,
                          ),
                        }}
                      >
                        <caption className="sr-only">选择要变更的域名</caption>
                        <ResizableColgroup
                          columns={PICKER_COLUMNS}
                          widths={pickerWidths.widths}
                          leadingWidth={PICKER_SELECT_WIDTH}
                        />
                        <thead>
                          <tr>
                            <th scope="col" className="col-check">
                              <span className="sr-only">选择</span>
                            </th>
                            {PICKER_COLUMNS.map((column, index) => (
                              <th
                                scope="col"
                                className="data-col"
                                style={{ width: pickerWidths.widths[column.key] }}
                                key={column.key}
                              >
                                <span className="th-head">
                                  <span className="th-label">{column.label}</span>
                                  {column.key === "status" ? <StatusHelpButton /> : null}
                                </span>
                                <ColumnResizer
                                  label={column.label}
                                  width={pickerWidths.widths[column.key]}
                                  min={column.min}
                                  max={column.max}
                                  defaultWidth={column.width}
                                  onChange={(value) => pickerWidths.setWidth(column.key, value)}
                                  isLast={index === PICKER_COLUMNS.length - 1}
                                />
                              </th>
                            ))}
                            <FillerHeaderCell />
                          </tr>
                        </thead>
                        <tbody>
                          {candidates.map((domain) => {
                            const readOnly = domain.accountMode !== "read_write";
                            const selectedRow = selected.has(domain.id);
                            return (
                              <tr
                                className={`${readOnly ? "is-disabled" : "is-clickable"} ${selectedRow ? "is-selected" : ""}`.trim()}
                                key={domain.id}
                                onClick={(event) => {
                                  if (readOnly) return;
                                  if (
                                    (event.target as HTMLElement).closest(
                                      "input, button, a, label, select, textarea",
                                    )
                                  ) {
                                    return;
                                  }
                                  if (window.getSelection()?.toString().trim()) return;
                                  toggleSelected(domain);
                                }}
                              >
                                <td className="col-check">
                                  <input
                                    className="row-check"
                                    type="checkbox"
                                    aria-label={
                                      readOnly
                                        ? `${domain.name}（账号只读，不能选择）`
                                        : `选择 ${domain.name}`
                                    }
                                    checked={selectedRow}
                                    disabled={readOnly}
                                    onChange={() => toggleSelected(domain)}
                                  />
                                </td>
                                <td className="truncate" title={domain.name}>
                                  <span className="domain-name">{domain.name}</span>
                                </td>
                                <td>
                                  <StatusBadge
                                    status={domain.statusNorm}
                                    accountBlocked={domain.accountBlocked}
                                  />
                                </td>
                                <td>
                                  <AccountStatusBadge
                                    status={domain.accountStatus}
                                    accountBlocked={domain.accountBlocked}
                                  />
                                </td>
                                <td>
                                  <ProviderBadge provider={domain.provider} />
                                </td>
                                <td>
                                  <span
                                    className="picker-account-cell"
                                    title={
                                      readOnly
                                        ? `${domain.accountLabel}（账号只读，不能选择）`
                                        : domain.accountLabel
                                    }
                                  >
                                    <span className="picker-account-label">
                                      {domain.accountLabel}
                                    </span>
                                    {readOnly ? (
                                      <span className="picker-reason" title="账号只读，不能选择">
                                        只读
                                      </span>
                                    ) : null}
                                  </span>
                                </td>
                                <td className="picker-ns-cell">{domain.nameservers.length} NS</td>
                                <FillerBodyCell />
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </section>
                  )}
                </div>
                <div className="table-footer picker-footer">
                  <div className="picker-footer-meta">
                    <span>
                      第 {candidateTotal === 0 ? 0 : (pickerPage - 1) * pickerPageSize + 1}–
                      {Math.min(pickerPage * pickerPageSize, candidateTotal)} 条，共{" "}
                      {candidateTotal.toLocaleString("zh-CN")} 个域名
                    </span>
                    {!compactPicker && !pickerWidthsAreDefault ? (
                      <button className="btn-link" type="button" onClick={pickerWidths.resetWidths}>
                        <Icon name="rotate" size={12} /> 恢复默认列宽
                      </button>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <label className="page-size">
                      每页
                      <select
                        className="select"
                        value={pickerPageSize}
                        onChange={(event) => {
                          const next = parseListPageSize(event.target.value);
                          if (!next) return;
                          setPickerPageSizeOverride(next);
                          setCandidatePage(1);
                        }}
                      >
                        {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                    </label>
                    <nav className="pagination" aria-label="候选域名分页">
                      <button
                        className="page-btn"
                        type="button"
                        aria-label="上一页"
                        disabled={pickerPage <= 1}
                        onClick={() => setCandidatePage(pickerPage - 1)}
                      >
                        <Icon name="chevronLeft" size={13} />
                      </button>
                      {Array.from({ length: Math.min(5, candidateTotalPages) }, (_, index) => {
                        const candidate =
                          Math.max(1, Math.min(candidateTotalPages - 4, pickerPage - 2)) + index;
                        return candidate <= candidateTotalPages ? (
                          <button
                            className="page-btn"
                            type="button"
                            key={candidate}
                            aria-current={candidate === pickerPage ? "page" : undefined}
                            onClick={() => setCandidatePage(candidate)}
                          >
                            {candidate}
                          </button>
                        ) : null;
                      })}
                      <button
                        className="page-btn"
                        type="button"
                        aria-label="下一页"
                        disabled={pickerPage >= candidateTotalPages}
                        onClick={() => setCandidatePage(pickerPage + 1)}
                      >
                        <Icon name="chevronRight" size={13} />
                      </button>
                    </nav>
                  </div>
                </div>
                {selectedCount > 0 ? (
                  <details className="selected-domains">
                    <summary>已选 {selectedCount} 个域名（跨页、跨筛选保留）</summary>
                    <div className="selected-domain-list">
                      {selectedDomains.length === 0 ? (
                        <span className="muted">正在读取已选域名…</span>
                      ) : (
                        selectedDomains.map((domain) => (
                          <div className="selected-domain-row" key={domain.id}>
                            <code>{domain.name}</code>
                            <span>
                              {domain.accountLabel}
                              {domain.accountMode !== "read_write" ? " · 只读" : ""}
                            </span>
                            <button
                              className="icon-btn icon-btn-sm"
                              type="button"
                              aria-label={`移除 ${domain.name}`}
                              onClick={() => removeSelected(domain.id)}
                            >
                              <Icon name="x" size={12} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </details>
                ) : null}
                <p className="meta-line" style={{ marginTop: 8 }}>
                  <Icon name="info" size={13} />{" "}
                  筛选结果分页；已选域名跨页、跨筛选保留，最终以已选清单为准。
                </p>
              </div>
              <div className="wizard-card-footer">
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => navigate("/domains")}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={summaryEligible === 0 || overLimit || detailsLoading || detailsError}
                  title={
                    overLimit
                      ? `一次最多选择 ${MAX_NAMESERVER_SELECTION} 个域名`
                      : detailsLoading
                        ? "正在读取已选域名"
                        : detailsError
                          ? "部分已选域名无法读取"
                          : undefined
                  }
                  onClick={() => setStep(2)}
                >
                  下一步：填写名称服务器 <Icon name="arrowRight" size={15} />
                </button>
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="wizard-card">
              <div className="wizard-card-head">
                <h2 className="wizard-card-title">填写目标名称服务器</h2>
                <p className="wizard-card-sub">
                  2–6 个合法 FQDN；Hostinger 域名最多 4 个，Ultahost 域名最多 5 个，Wix 仅支持恰好 2
                  个。小写、去重、不接受 IP。变更后 DNS 托管将切换。Ultahost
                  不返回当前名称服务器，写入后也无法回读确认。
                </p>
              </div>
              <div className="wizard-card-body">
                {hasLiveSelection ? (
                  <div className="callout" style={{ marginBottom: 14 }}>
                    <Icon name="info" size={14} />{" "}
                    已选真实账号域名：示例预设已隐藏，请手动填写你实际使用的名称服务器。
                  </div>
                ) : (
                  <div className="preset-row">
                    <span className="preset-label">快速填充</span>
                    {PRESETS.map((preset) => (
                      <button
                        className="preset"
                        type="button"
                        key={preset.label}
                        onClick={() => {
                          setTargets([...preset.hosts]);
                          setTargetErrors({});
                          setGeneralError("");
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
                <p className="field-help" style={{ margin: "0 0 12px" }}>
                  示例预设只用于 Mock 演示；真实域名请填写你实际使用的名称服务器。
                </p>
                <div className="ns-input-list">
                  {targets.map((target, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: nameserver rows are positional inputs
                    <div className="ns-input-row" key={index}>
                      <div className="field" style={{ flex: 1 }}>
                        <label htmlFor={`ns-${index}`}>名称服务器 {index + 1}</label>
                        <input
                          id={`ns-${index}`}
                          value={target}
                          placeholder="ns1.example.com"
                          spellCheck={false}
                          onChange={(event) => {
                            const next = [...targets];
                            next[index] = event.target.value;
                            setTargets(next);
                            setTargetErrors((current) => ({ ...current, [index]: "" }));
                          }}
                          aria-invalid={Boolean(targetErrors[index])}
                        />
                        {targetErrors[index] ? (
                          <span className="field-error">{targetErrors[index]}</span>
                        ) : null}
                      </div>
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label={`移除名称服务器 ${index + 1}`}
                        disabled={targets.length <= 2}
                        onClick={() =>
                          setTargets((current) =>
                            current.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                        style={{ marginTop: 24 }}
                      >
                        <Icon name="minus" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginTop: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={targets.length >= 6}
                    onClick={() => setTargets((current) => [...current, ""])}
                  >
                    <Icon name="plus" size={13} /> 添加一行
                  </button>
                  <span className="field-help">最多 6 个；当前 {targets.length} 个</span>
                </div>
                {generalError ? (
                  <div className="inline-error">
                    <Icon name="alert" size={15} />
                    <span>{generalError}</span>
                  </div>
                ) : null}
                <div className="callout" style={{ marginTop: 14 }}>
                  <Icon name="info" size={14} /> 执行变更会按域名所属账号调用注册商：Mock
                  账号只更新本地演示数据，真实账号会写入并回读。只读账号的域名不会进入本次操作。
                </div>
              </div>
              <div className="wizard-card-footer">
                <button className="btn btn-ghost" type="button" onClick={() => setStep(1)}>
                  <Icon name="arrowLeft" size={15} /> 上一步
                </button>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={planMutation.isPending}
                  onClick={() => void createPlan()}
                >
                  {planMutation.isPending ? (
                    "正在生成计划…"
                  ) : (
                    <>
                      生成执行计划 <Icon name="arrowRight" size={15} />
                    </>
                  )}
                </button>
              </div>
            </section>
          ) : null}

          {step === 3 && plan ? (
            <section className="wizard-card">
              <div className="wizard-card-head">
                <h2 className="wizard-card-title">确认执行计划</h2>
                <p className="wizard-card-sub">
                  确认后按每批 {MAX_NAMESERVER_BATCH}{" "}
                  个依次执行；遇到限流或认证错误会提前停止当前批并暂停，剩余批次可继续。
                </p>
              </div>
              <div className="wizard-card-body">
                <div className="alert alert-info" style={{ marginBottom: 14 }}>
                  <Icon name="info" size={16} />
                  <div>
                    <strong>目标 NS：</strong>
                    <span className="mono">{plan.targetNameservers.join(", ")}</span>
                    <br />
                    将修改 {plan.summary.eligible} 个域名，分 {plannedBatches} 批执行；
                    变更后由新的名称服务器回答 DNS。
                    {plan.summary.ineligible > 0
                      ? ` 其中 ${plan.summary.ineligible} 个只读或不可变更，已跳过。`
                      : ""}
                  </div>
                </div>
                {plan.risks.length > 0 ? (
                  <div className="risk-list">
                    {plan.risks.map((risk) => (
                      <div className="risk-item" key={risk.code}>
                        <Icon name="alert" size={15} />
                        <div>
                          <strong>{risk.message}</strong>
                          <br />
                          {risk.domainIds.length} 个域名
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="alert alert-success" style={{ marginBottom: 14 }}>
                    <Icon name="checkCircle" size={16} />
                    <div>没有发现阻断项。确认后将创建批次并逐条回读结果。</div>
                  </div>
                )}
                {needsDnssecAck ? (
                  <label className="check-row" style={{ marginBottom: 14 }}>
                    <input
                      type="checkbox"
                      checked={dnssecConfirm}
                      onChange={(event) => setDnssecConfirm(event.target.checked)}
                    />
                    <span>
                      我已知晓 DNSSEC 可能导致解析中断的风险，并确认已在注册商/DNS
                      侧完成关闭或密钥迁移准备
                    </span>
                  </label>
                ) : null}
                <div className="diff-scroll">
                  <table className="diff-table">
                    <thead>
                      <tr>
                        <th>域名</th>
                        <th>当前 NS</th>
                        <th>目标 NS</th>
                        <th>域名状态</th>
                        <th>账号状态</th>
                        <th>资格</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.items.map((item) => (
                        <tr key={item.domainId}>
                          <td>
                            <code>{item.name}</code>
                          </td>
                          <td>
                            <div className="diff-ns">
                              {item.currentNameservers.length === 0 ? (
                                <span className="subtle">未知（API 不返回）</span>
                              ) : (
                                item.currentNameservers.map((host) => (
                                  <span
                                    key={host}
                                    className={
                                      item.targetNameservers.includes(host) ? "" : "remove"
                                    }
                                  >
                                    {host}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="diff-ns">
                              {item.targetNameservers.map((host) => {
                                const unchanged = item.currentNameservers.includes(host);
                                return (
                                  <span key={host} className={unchanged ? "" : "add"}>
                                    {unchanged ? host : `+ ${host}`}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td>
                            <StatusBadge
                              status={item.statusNorm}
                              accountBlocked={item.accountBlocked}
                            />
                          </td>
                          <td>
                            <AccountStatusBadge
                              status={item.accountStatus}
                              accountBlocked={item.accountBlocked}
                            />
                          </td>
                          <td>
                            {item.eligible ? (
                              <span className="result-state ok">可变更</span>
                            ) : (
                              <span className="result-state bad">不可变更</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {createError ? (
                  <div className="inline-error" style={{ marginBottom: 12 }}>
                    <Icon name="alert" size={15} />
                    <span>{createError}</span>
                    <Link className="btn-link" to="/nameservers/batches">
                      打开批次历史
                    </Link>
                  </div>
                ) : null}
              </div>
              <div className="wizard-card-footer">
                <label className="check-row footer-confirm">
                  <input
                    type="checkbox"
                    checked={confirm}
                    onChange={(event) => setConfirm(event.target.checked)}
                  />
                  <span>
                    我已确认将修改 <strong>{plan.summary.eligible}</strong> 个域名的名称服务器（共{" "}
                    {selectedCount} 个已选，分 {plannedBatches} 批执行）
                  </span>
                </label>
                <div className="wizard-footer-actions">
                  <button className="btn btn-ghost" type="button" onClick={() => setStep(2)}>
                    <Icon name="arrowLeft" size={15} /> 上一步修改
                  </button>
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={
                      !confirm ||
                      (needsDnssecAck && !dnssecConfirm) ||
                      plan.summary.eligible === 0 ||
                      createBatchMutation.isPending ||
                      plannedBatches === 0
                    }
                    onClick={() => void execute()}
                  >
                    {createBatchMutation.isPending ? (
                      "正在创建批次…"
                    ) : (
                      <>
                        创建批次并执行 {plan.summary.eligible} 个变更（{plannedBatches} 批）{" "}
                        <Icon name="arrowRight" size={15} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </section>
          ) : null}
        </div>

        <aside className="wizard-summary" aria-label="变更影响摘要">
          <div className="wizard-summary-head">影响摘要</div>
          <div className="wizard-summary-body">
            <div className="summary-metric">
              <span>已选域名</span>
              <strong>{selectedCount}</strong>
            </div>
            <div className="summary-metric">
              <span>可变更</span>
              <strong>{detailsLoading ? "…" : summaryEligible}</strong>
            </div>
            <div className={`summary-metric ${selectedCount - summaryEligible > 0 ? "warn" : ""}`}>
              <span>只读阻断</span>
              <strong>{detailsLoading ? "…" : selectedCount - summaryEligible}</strong>
            </div>
            <div className="summary-metric">
              <span>目标 NS</span>
              <strong>{targets.filter(Boolean).length}</strong>
            </div>
            <div className="summary-metric">
              <span>执行批次</span>
              <strong>{detailsLoading ? "…" : plannedBatches}</strong>
            </div>
            {detailsLoading || detailsError ? (
              <div className="summary-note">
                {detailsLoading ? "正在读取已选域名…" : "部分已选域名无法读取，请重试。"}
              </div>
            ) : (
              <div className="summary-note">
                {step === 1
                  ? "选择域名后继续。只读账号的域名不会进入变更；已选域名跨页、跨筛选保留。"
                  : step === 2
                    ? "目标 NS 校验通过后生成执行计划。"
                    : "确认后创建批次并打开执行详情；批次进度保存在服务端，剩余批次可回到详情页继续。"}
              </div>
            )}
          </div>
        </aside>
      </div>

      <DomainListPasteDialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        onApply={applyPastedDomains}
        selectedIds={selected}
      />
    </div>
  );
}
