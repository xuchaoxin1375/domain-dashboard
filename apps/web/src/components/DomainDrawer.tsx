import {
  type DnssecDisableResult,
  type DomainDetail,
  isAccountApiUnavailable,
  isDnssecRiskCode,
  isRegistryFallbackCandidate,
  type NameserverPreview,
  PROVIDER_LABELS,
  PROVIDER_LOCK_KNOWN,
  PROVIDER_NAMESERVER_LIMITS,
  type RegistryDomainSnapshot,
  registryDomainSnapshotFromLookup,
  type WhoisLookupResult,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client.js";
import {
  useApplyNameservers,
  useDisableDomainDnssec,
  useDomain,
  useDomainWhoisLookup,
  useOperation,
  usePreviewNameservers,
} from "../api/queries.js";
import { copyText } from "../lib/clipboard.js";
import { formatDateLong, formatDateTime, splitDomain } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { createIdempotencyKey } from "../lib/ids.js";
import { formatOperationItemError } from "../lib/nameserver-batches.js";
import { validateTargetNameservers } from "../lib/nameservers.js";
import {
  compareRegistryDomain,
  describeRegistryNameserverReference,
  needsRegistryDomainAutoLookup,
  needsRegistryReferenceBlock,
  REGISTRY_COMPARISON_STATUS_LABELS,
  REGISTRY_COMPARISON_STATUSES,
  type RegistryNameserverReferenceView,
  type RegistryQueryFailure,
  registryFailureFromLookup,
} from "../lib/registry-domain.js";
import { useMediaQuery } from "../lib/use-media.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { DomainWebsiteLink } from "./DomainWebsiteLink.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";
import { useToast } from "./ToastProvider.js";
import { WhoisDetails } from "./WhoisDetails.js";

type NsMode = "view" | "edit" | "confirm" | "running" | "done";
type DnssecMode = "view" | "confirm" | "running" | "result";
type QueryMode = "auto" | "manual";

const PUSH_DRAWER_QUERY = "(min-width: 1200px)";

const OPERATION_STATUS_LABELS: Record<string, string> = {
  queued: "排队中",
  running: "执行中",
  succeeded: "成功",
  presumed_success: "推测成功",
  partial: "部分成功",
  failed: "失败",
  interrupted: "已中断",
  unknown: "未确认",
  skipped: "未执行",
};

const OPERATION_ACTION_LABELS: Record<string, string> = {
  "nameservers.update": "名称服务器变更",
  "dnssec.disable": "关闭 DNSSEC",
};

const DNSSEC_STATUS_LABELS: Record<DomainDetail["dnssec"]["status"], string> = {
  enabled: "开启",
  disabled: "关闭",
  unknown: "未知",
};

function editableNameservers(domain: DomainDetail, max: number): string[] {
  const values = domain.nameservers.map((ns) => ns.host).slice(0, max);
  while (values.length < 2) values.push("");
  return values;
}

function RegistryNameserverReferenceBlock({
  reference,
  pending,
  refreshError,
  onRefresh,
  onCopy,
}: {
  reference: RegistryNameserverReferenceView | null;
  pending: boolean;
  refreshError: string;
  onRefresh: () => void;
  onCopy: (value: string) => void;
}) {
  const unavailable = reference?.kind === "unavailable";
  const refreshing = pending && Boolean(reference);
  const buttonDisabled = pending || !reference;
  return (
    <div
      className={unavailable ? "alert alert-warning" : "callout"}
      style={{
        marginTop: 12,
        display: "grid",
        gap: 8,
        alignItems: "stretch",
        fontSize: "var(--text-xs)",
      }}
      role={unavailable ? "alert" : undefined}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "wrap",
            minWidth: 0,
          }}
        >
          <Icon name={unavailable ? "alert" : "info"} size={14} />
          <strong>{unavailable ? "注册局参考不可用" : "注册局参考"}</strong>
          {reference?.source ? (
            <span className="kind-badge">{reference.source === "rdap" ? "RDAP" : "WHOIS"}</span>
          ) : null}
          {reference?.partial ? <span className="kind-badge">旧缓存部分快照</span> : null}
          <span className="field-help">可能有延迟</span>
        </span>
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          style={{ marginLeft: "auto" }}
          aria-disabled={buttonDisabled || undefined}
          onClick={() => {
            if (!buttonDisabled) onRefresh();
          }}
        >
          <Icon
            name={pending ? "loader" : reference ? "refresh" : "loader"}
            size={13}
            className={pending || !reference ? "spin" : undefined}
          />
          {pending
            ? reference
              ? "刷新中…"
              : "查询中…"
            : reference
              ? reference.kind === "unavailable"
                ? "重新查询"
                : "刷新参考"
              : "查询中…"}
        </button>
      </div>
      {!reference ? (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Icon name="loader" size={14} className="spin" /> 正在查询注册局参考…
        </div>
      ) : null}
      {reference?.fetchedAt ? (
        <div className="meta-line">
          <span>上次查询：{formatDateTime(reference.fetchedAt)}</span>
          {refreshing ? (
            <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Icon name="loader" size={12} className="spin" /> 正在刷新参考…
            </span>
          ) : null}
        </div>
      ) : refreshing ? (
        <div className="meta-line" role="status">
          <Icon name="loader" size={12} className="spin" /> 正在刷新参考…
        </div>
      ) : null}
      {reference?.kind === "available" ? (
        <div className="ns-list">
          {reference.hosts.map((host) => (
            <div className="ns-row" key={host}>
              <code title={host}>{host}</code>
              <button
                className="icon-btn icon-btn-sm"
                type="button"
                aria-label={`复制注册局参考 ${host}`}
                onClick={() => onCopy(host)}
              >
                <Icon name="copy" size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {reference?.kind === "empty" ? <div>注册局参考未返回名称服务器。</div> : null}
      {reference?.kind === "not_registered" ? (
        <div>注册局返回未注册，无法提供名称服务器参考。</div>
      ) : null}
      {unavailable && reference ? (
        <div>
          {reference.message}
          {reference.errorCode ? (
            <>
              <br />
              <span className="mono">错误码：{reference.errorCode}</span>
            </>
          ) : null}
          {refreshError ? (
            <>
              <br />
              本次刷新失败：{refreshError}
            </>
          ) : null}
        </div>
      ) : null}
      {!unavailable && refreshError ? (
        <div
          className="alert alert-warning"
          role="alert"
          style={{ padding: "8px 10px", fontSize: "var(--text-xs)" }}
        >
          <Icon name="alert" size={14} />
          <div>
            <strong>刷新失败</strong>
            <br />
            {refreshError}
          </div>
        </div>
      ) : null}
      <div className="field-help">
        来自注册局
        WHOIS/RDAP，以上为上次查询结果，可能有延迟，不能替代注册商回读或作为写入确认依据。
      </div>
    </div>
  );
}

export function DomainDrawer({
  domainId,
  onClose,
  onEditAccountConfig,
}: {
  domainId: string | null;
  onClose: () => void;
  onEditAccountConfig?: (accountId: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const openedAtRef = useRef(0);
  const triggerRef = useRef<HTMLElement | null>(null);
  const openModeRef = useRef<"push" | "overlay" | null>(null);
  const suppressCloseRef = useRef(false);
  const isPush = useMediaQuery(PUSH_DRAWER_QUERY);
  const titleId = useId();
  const detail = useDomain(domainId);
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const domain = detail.data;
  const maxNameservers =
    domain?.provider === "hostinger"
      ? 4
      : domain
        ? (PROVIDER_NAMESERVER_LIMITS[domain.provider]?.max ?? 6)
        : 6;
  const nameserversKnown = domain?.flags.nameserversKnown !== false;
  const nameserversUnknownReason =
    domain?.provider === "ultahost"
      ? "Ultahost API 不返回"
      : domain?.provider === "wix"
        ? "Wix 当前 API 不返回注册商委派 NS"
        : "注册商 API 不返回";
  const [nsMode, setNsMode] = useState<NsMode>("view");
  const [nsValues, setNsValues] = useState<string[]>([]);
  const [nsErrors, setNsErrors] = useState<Record<number, string>>({});
  const [nsGeneralError, setNsGeneralError] = useState("");
  const [preview, setPreview] = useState<NameserverPreview | null>(null);
  const [dnssecAck, setDnssecAck] = useState(false);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [dnssecMode, setDnssecMode] = useState<DnssecMode>("view");
  const [dnssecResult, setDnssecResult] = useState<DnssecDisableResult | null>(null);
  const [dnssecError, setDnssecError] = useState("");
  const dnssecKeyRef = useRef<string | null>(null);
  const dnssecCancelRef = useRef<HTMLButtonElement>(null);
  const dnssecTriggerRef = useRef<HTMLButtonElement>(null);
  const previewMutation = usePreviewNameservers();
  const applyMutation = useApplyNameservers();
  const disableDnssecMutation = useDisableDomainDnssec();
  const operation = useOperation(operationId);
  const whoisLookup = useDomainWhoisLookup();
  const [whoisResult, setWhoisResult] = useState<WhoisLookupResult | null>(null);
  const [whoisFailure, setWhoisFailure] = useState<RegistryQueryFailure | null>(null);
  const [whoisPending, setWhoisPending] = useState(false);
  const [whoisPendingMode, setWhoisPendingMode] = useState<QueryMode | null>(null);
  const whoisRequestRef = useRef(0);
  const whoisBusyRef = useRef(false);
  const autoWhoisRef = useRef<string | null>(null);
  const completedOperationRef = useRef<string | null>(null);
  const lastDomainIdRef = useRef<string | null>(null);
  const autoEditRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (domainId && isPush) {
      document.body.classList.add("domain-drawer-pushed");
    } else {
      document.body.classList.remove("domain-drawer-pushed");
    }
    return () => document.body.classList.remove("domain-drawer-pushed");
  }, [domainId, isPush]);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const mode = isPush ? "push" : "overlay";
    if (!domainId) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) {
      triggerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (isPush) dialog.show();
      else dialog.showModal();
      openedAtRef.current = Date.now();
      openModeRef.current = mode;
      return;
    }
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body &&
      !dialog.contains(document.activeElement)
    ) {
      triggerRef.current = document.activeElement;
    }
    if (openModeRef.current !== mode) {
      suppressCloseRef.current = true;
      dialog.close();
      if (isPush) dialog.show();
      else dialog.showModal();
      openModeRef.current = mode;
    }
  }, [domainId, isPush]);

  function handleDialogClose() {
    if (suppressCloseRef.current) {
      suppressCloseRef.current = false;
      return;
    }
    if (openModeRef.current === "push") {
      const trigger = triggerRef.current;
      if (trigger?.isConnected) trigger.focus();
    }
    openModeRef.current = null;
    onClose();
  }

  useEffect(() => {
    if (lastDomainIdRef.current === domainId) return;
    lastDomainIdRef.current = domainId;
    setNsMode("view");
    setNsValues([]);
    setNsErrors({});
    setNsGeneralError("");
    setPreview(null);
    setDnssecAck(false);
    setOperationId(null);
    setDnssecMode("view");
    setDnssecResult(null);
    setDnssecError("");
    dnssecKeyRef.current = null;
    completedOperationRef.current = null;
    autoEditRef.current = null;
    whoisRequestRef.current += 1;
    whoisBusyRef.current = false;
    autoWhoisRef.current = null;
    setWhoisResult(null);
    setWhoisFailure(null);
    setWhoisPending(false);
    setWhoisPendingMode(null);
  }, [domainId]);

  useEffect(() => {
    if (dnssecMode !== "confirm") return;
    const frame = window.requestAnimationFrame(() => {
      dnssecCancelRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dnssecMode]);

  useEffect(() => {
    if (!domain) return;
    const key = domain.id;
    if (autoEditRef.current === key) return;
    autoEditRef.current = key;
    setNsValues(editableNameservers(domain, maxNameservers));
    setNsErrors({});
    setNsGeneralError("");
    setPreview(null);
    setOperationId(null);
    completedOperationRef.current = null;
    setNsMode("edit");
  }, [domain, maxNameservers]);

  const operationStatus = operation.data?.status;
  useEffect(() => {
    if (!operationId || !operationStatus) return;
    if (
      !["succeeded", "presumed_success", "partial", "failed", "interrupted"].includes(
        operationStatus,
      )
    )
      return;
    if (completedOperationRef.current === operationId) return;
    completedOperationRef.current = operationId;
    setNsMode("done");
    if (domainId) {
      void queryClient.invalidateQueries({ queryKey: ["domain", domainId] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    }
  }, [operationId, operationStatus, domainId, queryClient]);

  async function copy(value: string) {
    if (await copyText(value)) {
      notify("ok", "已复制", value);
    } else {
      notify("bad", "复制失败", "请手动选择文本复制。");
    }
  }

  const queryWhois = useCallback(
    async (refresh: boolean, mode: QueryMode) => {
      if (!domain || whoisBusyRef.current) return;
      whoisBusyRef.current = true;
      const requestedId = domain.id;
      const requestId = ++whoisRequestRef.current;
      setWhoisPending(true);
      setWhoisPendingMode(mode);
      setWhoisFailure(null);
      try {
        const result = await whoisLookup.mutateAsync({ id: requestedId, refresh });
        if (whoisRequestRef.current !== requestId) return;
        const failure = registryFailureFromLookup(result);
        if (failure) {
          setWhoisFailure(failure);
          return;
        }
        setWhoisResult(result);
        const snapshot = registryDomainSnapshotFromLookup(result);
        if (snapshot) {
          queryClient.setQueryData<DomainDetail>(["domain", requestedId], (current) => {
            if (!current || current.id !== requestedId) return current;
            return { ...current, registryDomain: snapshot };
          });
        }
        // 服务端已同步完整快照；重取本地域名与列表，让详情、对比与列表浅色兜底即时更新。
        void queryClient.invalidateQueries({ queryKey: ["domains"] });
        void queryClient.invalidateQueries({ queryKey: ["domain", requestedId] });
      } catch (error) {
        if (whoisRequestRef.current !== requestId) return;
        setWhoisFailure({
          message: error instanceof ApiError ? error.message : "注册局查询失败，请稍后重试。",
          errorCode: error instanceof ApiError ? error.code : null,
        });
      } finally {
        if (whoisRequestRef.current === requestId) {
          whoisBusyRef.current = false;
          setWhoisPending(false);
          setWhoisPendingMode(null);
        }
      }
    },
    [domain, queryClient, whoisLookup],
  );

  useEffect(() => {
    if (!domain || !needsRegistryDomainAutoLookup(domain)) return;
    if (autoWhoisRef.current === domain.id) return;
    autoWhoisRef.current = domain.id;
    void queryWhois(false, "auto");
  }, [domain, queryWhois]);

  function resetNameservers() {
    if (!domain) return;
    setNsValues(editableNameservers(domain, maxNameservers));
    setNsErrors({});
    setNsGeneralError("");
    setPreview(null);
    setDnssecAck(false);
    setOperationId(null);
    completedOperationRef.current = null;
    setNsMode("edit");
  }

  function updateNsValue(index: number, value: string) {
    setNsValues((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? value : item)),
    );
    setNsErrors((current) => ({ ...current, [index]: "" }));
  }

  function addNsRow() {
    setNsValues((current) => (current.length >= maxNameservers ? current : [...current, ""]));
  }

  function removeNsRow(index: number) {
    setNsValues((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setNsErrors({});
  }

  async function saveNameservers() {
    if (!domain) return;
    const validation = validateTargetNameservers(nsValues, maxNameservers);
    setNsErrors(validation.errors);
    setNsGeneralError(validation.general);
    if (validation.general || Object.values(validation.errors).some(Boolean)) return;

    try {
      const result = await previewMutation.mutateAsync({
        domainIds: [domain.id],
        targetNameservers: validation.values,
      });
      const item = result.items[0];
      if (!item) {
        setNsGeneralError("预览失败，请稍后重试。");
        return;
      }
      if (item.riskCodes.includes("ALREADY_MATCHING")) {
        setNsGeneralError("当前名称服务器已经是目标值，无需变更。");
        return;
      }
      if (item.riskCodes.includes("PROVIDER_NAMESERVER_LIMIT")) {
        const providerName = domain.provider ? PROVIDER_LABELS[domain.provider] : "";
        setNsGeneralError(`${providerName} 最多支持 ${maxNameservers} 个名称服务器。`);
        return;
      }
      if (!item.eligible) {
        setNsGeneralError("该域名当前不可变更，请检查域名状态。");
        return;
      }
      setPreview(result);
      setDnssecAck(false);
      setNsMode("confirm");
    } catch (error) {
      setNsGeneralError(error instanceof ApiError ? error.message : "预览失败，请稍后重试。");
    }
  }

  const dnssecRisks = preview ? preview.risks.filter((risk) => isDnssecRiskCode(risk.code)) : [];
  const dnssecRiskCodes = dnssecRisks.map((risk) => risk.code);
  const needsDnssecAck = dnssecRisks.length > 0;

  async function confirmApply() {
    if (!preview) return;
    if (needsDnssecAck && !dnssecAck) return;
    try {
      const result = await applyMutation.mutateAsync({
        input: {
          previewId: preview.id,
          confirmed: true,
          ...(dnssecRiskCodes.length > 0 ? { acknowledgedRiskCodes: dnssecRiskCodes } : {}),
        },
        key: createIdempotencyKey(),
      });
      setOperationId(result.operationId);
      setNsMode("running");
    } catch (error) {
      notify("bad", "执行失败", error instanceof ApiError ? error.message : "请重新预览后再试。");
    }
  }

  function finishResults() {
    setNsErrors({});
    setNsGeneralError("");
    setPreview(null);
    setDnssecAck(false);
    setOperationId(null);
    completedOperationRef.current = null;
    setNsMode("edit");
  }

  function startDnssecConfirm() {
    setDnssecError("");
    setDnssecResult(null);
    dnssecKeyRef.current = createIdempotencyKey();
    setDnssecMode("confirm");
  }

  function cancelDnssecConfirm() {
    setDnssecError("");
    dnssecKeyRef.current = null;
    setDnssecMode("view");
    window.requestAnimationFrame(() => dnssecTriggerRef.current?.focus());
  }

  async function confirmDisableDnssec() {
    if (!domain) return;
    const key = dnssecKeyRef.current ?? createIdempotencyKey();
    dnssecKeyRef.current = key;
    setDnssecError("");
    setDnssecMode("running");
    try {
      const result = await disableDnssecMutation.mutateAsync({ id: domain.id, key });
      setDnssecResult(result);
      setDnssecMode("result");
      if (result.status === "succeeded" && domainId) {
        queryClient.setQueryData<DomainDetail>(["domain", domainId], (current) => {
          if (!current) return current;
          return {
            ...current,
            dnssec: { ...current.dnssec, status: "disabled", canDisable: false },
          };
        });
        void queryClient.invalidateQueries({ queryKey: ["domain", domainId] });
        void queryClient.invalidateQueries({ queryKey: ["domains"] });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        dnssecKeyRef.current = null;
        setDnssecError(error.message);
      } else {
        setDnssecError("请求未完成，请核对 OpenProvider 后台状态后重试。");
      }
      setDnssecMode("confirm");
    }
  }

  const split = domain ? splitDomain(domain.name, domain.tld) : null;
  const liveSnapshot = whoisResult ? registryDomainSnapshotFromLookup(whoisResult) : null;
  const effectiveSnapshot: RegistryDomainSnapshot | null =
    liveSnapshot ?? domain?.registryDomain ?? null;
  const registryComparison =
    domain && effectiveSnapshot?.status === "registered"
      ? compareRegistryDomain(domain, effectiveSnapshot)
      : null;
  const accountUnavailable = domain ? isAccountApiUnavailable(domain) : false;
  const fallbackCandidate = domain ? isRegistryFallbackCandidate(domain) : false;
  const showRegistryReference = domain ? needsRegistryReferenceBlock(domain) : false;
  const registryReference = describeRegistryNameserverReference(
    effectiveSnapshot,
    effectiveSnapshot ? "" : (whoisFailure?.message ?? ""),
    effectiveSnapshot ? null : (whoisFailure?.errorCode ?? null),
  );
  const registryRefreshError = effectiveSnapshot && whoisFailure ? whoisFailure.message : "";
  const registryPendingLabel = effectiveSnapshot ? "刷新中…" : "查询中…";
  const registryButtonLabel = whoisPending
    ? registryPendingLabel
    : effectiveSnapshot
      ? "刷新注册局数据"
      : whoisFailure
        ? "重新查询"
        : "查询注册局数据";
  const registrySourceLabel =
    effectiveSnapshot?.source === "rdap"
      ? "RDAP"
      : effectiveSnapshot?.source === "whois"
        ? "WHOIS"
        : "注册局";

  return (
    <dialog
      ref={ref}
      className={isPush ? "drawer drawer-push" : "drawer"}
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      onClick={(event) => {
        if (isPush) return;
        if (event.target === event.currentTarget && Date.now() - openedAtRef.current > 300) {
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="drawer-shell">
        <div className="drawer-header">
          <div className="drawer-header-main">
            <div className="drawer-title-row">
              <span className="drawer-title" id={titleId}>
                {split ? split.base : "加载中…"}
                {split ? <span className="domain-tld">{split.suffix}</span> : null}
              </span>
              {domain ? (
                <span className="drawer-title-badges">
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
              ) : null}
            </div>
            {domain ? (
              <div className="drawer-sub">
                <ProviderBadge provider={domain.provider} />
                <span>·</span>
                {domain.accountLabel}
              </div>
            ) : null}
          </div>
          <div className="drawer-header-actions">
            {domain ? (
              <DomainWebsiteLink
                domainName={domain.name}
                className="icon-btn"
                ariaLabel={`打开网站 ${domain.name}`}
              >
                <Icon name="externalLink" size={17} />
              </DomainWebsiteLink>
            ) : null}
            <button className="icon-btn" type="button" aria-label="关闭域名详情" onClick={onClose}>
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>
        <div className="drawer-body">
          {detail.isPending ? <div className="muted">正在加载域名详情…</div> : null}
          {detail.isError ? (
            <div className="alert alert-danger">
              <Icon name="alertCircle" size={16} />
              <div>域名详情加载失败。关闭后重试。</div>
            </div>
          ) : null}
          {domain ? (
            <>
              {domain.syncError ? (
                <div className="alert alert-warning" style={{ marginBottom: 16 }}>
                  <Icon name="alert" size={16} />
                  <div>
                    <strong>同步提示</strong>
                    <br />
                    {domain.syncError}
                  </div>
                </div>
              ) : null}
              {domain.provider === "ultahost" ? (
                <div className="alert alert-info" style={{ marginBottom: 16 }}>
                  <Icon name="info" size={16} />
                  <div>
                    <strong>Ultahost API 限制</strong>
                    <br />
                    官方 API 不返回当前名称服务器与转移锁（锁定显示为未知）；NS
                    预览无法比较旧值，提交后也无法回读验证；写入请求未报错时结果按“推测成功”记录，仍需人工核对。最多支持
                    5 个名称服务器。
                  </div>
                </div>
              ) : null}
              {domain.provider === "wix" ? (
                <div className="alert alert-info" style={{ marginBottom: 16 }}>
                  <Icon name="info" size={16} />
                  <div>
                    <strong>Wix API 限制</strong>
                    <br />
                    Wix 账号资产不返回当前名称服务器与转移锁（显示为未知）；NS 写入仅支持恰好 2
                    个名称服务器；写入请求被拒绝时记为失败，未报错但当前无法回读时按“推测成功”记录，需用下方注册局参考或到
                    Wix 后台核对。
                  </div>
                </div>
              ) : null}
              <section className="drawer-section">
                <div className="drawer-section-title">关键信息</div>
                <dl className="fact-grid">
                  {[
                    ["到期时间", formatDateLong(domain.expiresAt)],
                    ["续费时间", formatDateLong(domain.renewalAt)],
                    [
                      "自动续费",
                      domain.autoRenewKnown ? (domain.autoRenew ? "开启" : "关闭") : "—",
                    ],
                    [
                      "转移锁",
                      PROVIDER_LOCK_KNOWN[domain.provider]
                        ? domain.locked
                          ? "已锁"
                          : "未锁"
                        : "—",
                    ],
                    ["隐私保护", domain.privacy ? "开启" : "关闭"],
                    ["生命周期", domain.lifecycle ?? "—"],
                    ["原始状态", domain.rawStatus],
                    ["最后同步", formatDateTime(domain.lastSyncedAt)],
                  ].map(([label, value]) => (
                    <div className="fact" key={label}>
                      <dt>{label}</dt>
                      <dd className={label === "原始状态" ? "mono" : undefined}>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Icon name="shield" size={14} /> DNSSEC
                  </span>
                  <span>
                    {domain.accountKind === "mock"
                      ? "不支持"
                      : DNSSEC_STATUS_LABELS[domain.dnssec.status]}
                  </span>
                </div>
                {domain.accountKind === "mock" ? (
                  <div className="callout">Mock 账号不支持 DNSSEC 状态读取或关闭。</div>
                ) : !domain.dnssec.supported ? (
                  <div className="callout">
                    <Icon name="info" size={14} /> 当前注册商 API 不返回 DNSSEC
                    状态，本面板无法读取或关闭 DNSSEC；请在注册商后台确认已关闭后再切换名称服务器。
                  </div>
                ) : (
                  <>
                    {domain.dnssec.status === "enabled" ? (
                      <div className="alert alert-warning">
                        <Icon name="alert" size={15} />
                        <div>
                          <strong>DNSSEC 已启用</strong>
                          <br />
                          启用 DNSSEC 时切换名称服务器（例如迁往 Cloudflare）可能导致解析失败。
                        </div>
                      </div>
                    ) : domain.dnssec.status === "disabled" ? (
                      <div className="callout">
                        DNSSEC 已关闭。如需重新开启，请在 OpenProvider 或 DNS
                        服务商控制台操作；本面板本版本只支持关闭。
                      </div>
                    ) : (
                      <div className="callout">
                        无法确认 DNSSEC 状态；请重新同步该账号或到 OpenProvider 控制台核对。
                      </div>
                    )}
                    {domain.dnssec.status === "enabled" && !domain.dnssec.canDisable ? (
                      <p className="field-help" style={{ marginTop: 8 }}>
                        当前域名状态不支持关闭 DNSSEC。
                      </p>
                    ) : null}
                    {domain.dnssec.canDisable && dnssecMode === "view" ? (
                      <div style={{ marginTop: 10 }}>
                        <button
                          ref={dnssecTriggerRef}
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={startDnssecConfirm}
                        >
                          <Icon name="lock" size={13} /> 关闭 DNSSEC…
                        </button>
                      </div>
                    ) : null}
                    {dnssecMode === "confirm" ? (
                      <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                        <div className="alert alert-warning">
                          <Icon name="alert" size={15} />
                          <div>
                            <strong>关闭 DNSSEC 前请确认影响</strong>
                            <br />
                            将向 OpenProvider 提交关闭 DNSSEC，移除域名的 DNSKEY 与注册局 DS
                            记录；不会修改名称服务器。
                            <br />
                            准备将域名接入 Cloudflare 时，关闭后需等待 DS 缓存过期（常见 24–48
                            小时，可用 dig DS 或注册局查询确认）再切换名称服务器。
                            <br />
                            完成后会回读注册商状态；回读未确认时会提示到 OpenProvider 后台核对。
                          </div>
                        </div>
                        {dnssecError ? (
                          <div className="inline-error" role="alert">
                            <Icon name="alert" size={15} />
                            <span>{dnssecError}</span>
                          </div>
                        ) : null}
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            ref={dnssecCancelRef}
                            className="btn btn-secondary btn-sm"
                            type="button"
                            onClick={cancelDnssecConfirm}
                          >
                            取消
                          </button>
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            disabled={disableDnssecMutation.isPending}
                            onClick={() => void confirmDisableDnssec()}
                          >
                            <Icon name="check" size={13} /> 确认关闭 DNSSEC
                          </button>
                        </div>
                      </div>
                    ) : null}
                    {dnssecMode === "running" ? (
                      <div className="callout" role="status" style={{ marginTop: 10 }}>
                        <Icon name="loader" size={14} className="spin" /> 正在向 OpenProvider
                        提交并回读…
                      </div>
                    ) : null}
                    {dnssecMode === "result" && dnssecResult ? (
                      <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                        {dnssecResult.status === "succeeded" ? (
                          <div className="alert alert-success" role="status">
                            <Icon name="checkCircle" size={16} />
                            <div>
                              <strong>
                                {dnssecResult.changed
                                  ? "DNSSEC 已关闭并回读确认"
                                  : "DNSSEC 已是关闭状态，已更新本地状态"}
                              </strong>
                              <br />
                              {dnssecResult.changed
                                ? "注册局或解析器缓存可能仍需 24–48 小时过期；请在切换名称服务器前用 dig DS 或注册局查询确认 DS 已消失。"
                                : "当前注册商侧已为关闭状态。"}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div
                              className={
                                dnssecResult.status === "failed"
                                  ? "alert alert-danger"
                                  : "alert alert-warning"
                              }
                              role="alert"
                            >
                              <Icon name="alert" size={16} />
                              <div>
                                <strong>
                                  {dnssecResult.status === "failed"
                                    ? "关闭失败"
                                    : dnssecResult.status === "interrupted"
                                      ? "操作已中断"
                                      : "关闭结果未确认"}
                                </strong>
                                <br />
                                {dnssecResult.errorMessage ??
                                  (dnssecResult.status === "failed"
                                    ? "注册商拒绝了本次变更。"
                                    : "未收到注册商确认，请核对实际状态。")}
                                {dnssecResult.status !== "failed"
                                  ? " 请到 OpenProvider 后台或重新同步核对，确认前不要切换名称服务器。"
                                  : ""}
                              </div>
                            </div>
                            <div>
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={startDnssecConfirm}
                              >
                                <Icon name="refresh" size={13} />{" "}
                                {dnssecResult.status === "failed" ? "重试" : "重新确认"}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ) : null}
                  </>
                )}
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">
                  <span>名称服务器</span>
                  <span>
                    {nsMode === "edit"
                      ? `${nsValues.length} 个`
                      : `${domain.nameservers.length} 条`}
                  </span>
                </div>
                {nsMode === "view" || nsMode === "done" ? (
                  domain.nameservers.length === 0 ? (
                    <div className="callout">
                      {nameserversKnown
                        ? "暂无名称服务器数据。"
                        : `当前名称服务器未知（${nameserversUnknownReason}）。`}
                    </div>
                  ) : (
                    <div className="ns-list">
                      {domain.nameservers.map((ns) => (
                        <div className="ns-row" key={ns.host}>
                          <code>{ns.host}</code>
                          <button
                            className="icon-btn icon-btn-sm"
                            type="button"
                            aria-label={`复制 ${ns.host}`}
                            onClick={() => void copy(ns.host)}
                          >
                            <Icon name="copy" size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                ) : null}
                {nsMode === "edit" ? (
                  <>
                    <div className="ns-input-list">
                      {nsValues.map((value, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: nameserver rows are positional inputs
                        <div className="ns-input-row" key={index}>
                          <div className="field">
                            <label htmlFor={`drawer-ns-${index}`}>名称服务器 {index + 1}</label>
                            <input
                              id={`drawer-ns-${index}`}
                              value={value}
                              placeholder="ns1.example.com"
                              spellCheck={false}
                              autoFocus={index === 0}
                              onChange={(event) => updateNsValue(index, event.target.value)}
                              aria-invalid={Boolean(nsErrors[index])}
                              aria-describedby={
                                nsErrors[index] ? `drawer-ns-error-${index}` : undefined
                              }
                            />
                            {nsErrors[index] ? (
                              <span className="field-error" id={`drawer-ns-error-${index}`}>
                                {nsErrors[index]}
                              </span>
                            ) : null}
                          </div>
                          <button
                            className="icon-btn"
                            type="button"
                            aria-label={`移除名称服务器 ${index + 1}`}
                            disabled={nsValues.length <= 2}
                            onClick={() => removeNsRow(index)}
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
                        disabled={nsValues.length >= maxNameservers}
                        onClick={addNsRow}
                      >
                        <Icon name="plus" size={13} /> 添加一行
                      </button>
                      <span className="field-help">
                        最多 {maxNameservers} 个；当前 {nsValues.length} 个
                      </span>
                    </div>
                    {nsGeneralError ? (
                      <div className="inline-error" style={{ marginTop: 8 }}>
                        <Icon name="alert" size={15} />
                        <span>{nsGeneralError}</span>
                      </div>
                    ) : null}
                    <p className="field-help" style={{ marginTop: 8 }}>
                      {nameserversKnown
                        ? "保存后会先显示一次确认；确认后才写入注册商并回读。"
                        : `保存后会先显示一次确认；确认后提交到注册商。${nameserversUnknownReason}；写入请求未报错但无法回读时按“推测成功”记录，需人工核对。`}
                    </p>
                  </>
                ) : null}
                {nsMode === "confirm" && preview ? (
                  <>
                    <div className="callout">
                      <Icon name="info" size={14} /> 确认后将把该域名的名称服务器替换为目标值。
                    </div>
                    <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                      <div className="field">
                        <span className="field-label">当前</span>
                        {(preview.items[0]?.currentNameservers ?? []).length === 0 ? (
                          <div className="callout">
                            {nameserversKnown
                              ? "当前名称服务器为空。"
                              : `当前名称服务器未知（${nameserversUnknownReason}）。`}
                          </div>
                        ) : (
                          <div className="ns-list">
                            {(preview.items[0]?.currentNameservers ?? []).map((host) => (
                              <div className="ns-row" key={host}>
                                <code>{host}</code>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="field">
                        <span className="field-label">目标</span>
                        <div className="ns-list">
                          {preview.targetNameservers.map((host) => (
                            <div className="ns-row" key={host}>
                              <code>{host}</code>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    {preview.risks.length > 0 ? (
                      <div
                        style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}
                      >
                        {preview.risks.map((risk) => (
                          <div className="alert alert-warning" key={risk.code}>
                            <Icon name="alert" size={15} />
                            <div>{risk.message}</div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {needsDnssecAck ? (
                      <label className="check-row" style={{ marginTop: 10 }}>
                        <input
                          type="checkbox"
                          checked={dnssecAck}
                          onChange={(event) => setDnssecAck(event.target.checked)}
                        />
                        <span>
                          我已知晓 DNSSEC 可能导致解析中断的风险，并确认已在注册商/DNS
                          侧完成关闭或密钥迁移准备
                        </span>
                      </label>
                    ) : null}
                  </>
                ) : null}
                {nsMode === "running" || nsMode === "done" ? (
                  <div style={{ marginTop: nsMode === "done" ? 12 : 0 }}>
                    {nsMode === "running" || !operation.data ? (
                      <div className="callout">
                        <Icon name="loader" size={14} className="spin" />{" "}
                        {nameserversKnown
                          ? "正在写入并回读，请稍候…"
                          : "正在提交名称服务器变更，请稍候…"}
                      </div>
                    ) : (
                      <div
                        className={`alert ${
                          operation.data.status === "succeeded"
                            ? "alert-success"
                            : operation.data.status === "partial" ||
                                operation.data.status === "presumed_success"
                              ? "alert-warning"
                              : "alert-danger"
                        }`}
                      >
                        <Icon
                          name={
                            operation.data.status === "succeeded"
                              ? "checkCircle"
                              : operation.data.status === "presumed_success"
                                ? "alertCircle"
                                : "alert"
                          }
                          size={16}
                        />
                        <div>
                          <strong>
                            {OPERATION_STATUS_LABELS[operation.data.status] ??
                              operation.data.status}
                          </strong>
                          <br />
                          {operation.data.items.map((item) => (
                            <div key={item.id}>
                              {item.domainName}：
                              {OPERATION_STATUS_LABELS[item.status] ?? item.status}
                              {item.errorMessage || item.errorCode
                                ? ` · ${formatOperationItemError(item)}`
                                : ""}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
                {showRegistryReference ? (
                  <RegistryNameserverReferenceBlock
                    reference={registryReference}
                    pending={whoisPending}
                    refreshError={registryRefreshError}
                    onRefresh={() => void queryWhois(true, "manual")}
                    onCopy={(value) => void copy(value)}
                  />
                ) : null}
              </section>
              <section className="drawer-section" aria-label="注册局数据与对比">
                <div className="drawer-section-title" style={{ flexWrap: "wrap" }}>
                  <span>注册局数据</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Link
                      className="btn btn-ghost btn-sm"
                      to={`/whois?domain=${encodeURIComponent(domain.name)}`}
                    >
                      <Icon name="arrowRight" size={13} /> 在工具页打开
                    </Link>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      aria-disabled={whoisPending || undefined}
                      onClick={() => {
                        if (!whoisPending) void queryWhois(true, "manual");
                      }}
                    >
                      <Icon
                        name={whoisPending ? "loader" : effectiveSnapshot ? "refresh" : "search"}
                        size={13}
                        className={whoisPending ? "spin" : undefined}
                      />
                      {registryButtonLabel}
                    </button>
                  </span>
                </div>
                {accountUnavailable ? (
                  <div className="alert alert-warning" role="status" style={{ marginBottom: 8 }}>
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>账号 API 暂不可用</strong>
                      <br />
                      本地 API 值为上次同步结果（最后同步：
                      {formatDateTime(domain.lastSyncedAt)}），对比仅供参考。
                    </div>
                  </div>
                ) : null}
                {effectiveSnapshot ? (
                  <div className="meta-line" style={{ marginBottom: 8 }}>
                    <span className="kind-badge">{registrySourceLabel}</span>
                    <span>上次查询：{formatDateTime(effectiveSnapshot.fetchedAt)}</span>
                    {effectiveSnapshot.partial ? (
                      <span className="kind-badge">旧缓存部分快照</span>
                    ) : null}
                    {whoisPending ? (
                      <span
                        role="status"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Icon name="loader" size={12} className="spin" /> 正在刷新注册局数据…
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {effectiveSnapshot && whoisFailure ? (
                  <div className="alert alert-warning" role="alert" style={{ marginBottom: 8 }}>
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>刷新失败，保留上次结果：{whoisFailure.message}</strong>
                      {whoisFailure.errorCode ? (
                        <>
                          <br />
                          <span className="mono">错误码：{whoisFailure.errorCode}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {effectiveSnapshot?.partial ? (
                  <div className="callout" role="status" style={{ marginBottom: 8 }}>
                    <Icon name="info" size={14} />{" "}
                    旧缓存仅缓存了名称服务器，刷新可获取完整注册局字段。
                  </div>
                ) : null}
                {effectiveSnapshot?.status === "not_registered" ? (
                  <div className="alert alert-warning" role="alert" style={{ marginBottom: 8 }}>
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>注册局返回未注册</strong>
                      <br />
                      可能已过期删除或本地数据过期，请核对；列表不会使用注册局值兜底。
                    </div>
                  </div>
                ) : null}
                {registryComparison ? (
                  <section className="registry-compare" aria-label="API 与注册局字段对比">
                    <div className="callout" role="status">
                      <strong>API 与注册局对比</strong>
                      <div className="registry-compare-summary">
                        {REGISTRY_COMPARISON_STATUSES.map((status) => (
                          <span key={status}>
                            {REGISTRY_COMPARISON_STATUS_LABELS[status]}{" "}
                            {registryComparison.counts[status]}
                          </span>
                        ))}
                      </div>
                    </div>
                    <ul className="registry-compare-list">
                      {registryComparison.items.map((item) => (
                        <li className="registry-compare-row" key={item.key}>
                          <div className="registry-compare-head">
                            <strong>{item.label}</strong>
                            <span
                              className={`kind-badge registry-compare-status is-${item.status}`}
                            >
                              {item.statusLabel}
                            </span>
                          </div>
                          <dl className="registry-compare-values">
                            <div>
                              <dt>API</dt>
                              <dd title={item.apiValue}>{item.apiValue}</dd>
                            </div>
                            <div>
                              <dt>注册局</dt>
                              <dd title={item.registryValue}>{item.registryValue}</dd>
                            </div>
                          </dl>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {!effectiveSnapshot && whoisPending ? (
                  <div className="callout" role="status">
                    <Icon name="loader" size={14} className="spin" />{" "}
                    {whoisPendingMode === "auto" ? "正在查询注册局参考…" : "正在查询注册局数据…"}
                  </div>
                ) : null}
                {!effectiveSnapshot && !whoisPending && whoisFailure ? (
                  <div className="alert alert-warning" role="alert">
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>注册局参考不可用</strong>
                      <br />
                      {whoisFailure.message}
                      {whoisFailure.errorCode ? (
                        <>
                          <br />
                          <span className="mono">错误码：{whoisFailure.errorCode}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {!effectiveSnapshot && !whoisPending && !whoisFailure ? (
                  <div className="callout">
                    尚未查询该域名的注册局数据。通过 WHOIS / RDAP
                    查询注册局、注册商、关键日期、状态与名称服务器，不修改任何配置。
                    {fallbackCandidate
                      ? " 当前域名属于注册局参考兜底对象，打开详情会自动查询一次。"
                      : ""}
                  </div>
                ) : null}
                {effectiveSnapshot && !effectiveSnapshot.partial ? (
                  <WhoisDetails
                    result={whoisResult ?? effectiveSnapshot}
                    raw={whoisResult?.raw ?? null}
                  />
                ) : null}
                <p className="field-help" style={{ marginTop: 8 }}>
                  来自注册局 WHOIS/RDAP，可能有延迟，仅作参考，不能替代注册商回读或写入确认。
                </p>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">账号</div>
                <div className="account-line">
                  <ProviderBadge provider={domain.provider} />
                  <div className="account-line-copy">
                    <strong>{domain.accountLabel}</strong>
                    <span>{domain.accountId}</span>
                  </div>
                  <AccountStatusBadge
                    status={domain.accountStatus}
                    accountBlocked={domain.accountBlocked}
                  />
                </div>
                {onEditAccountConfig ? (
                  <div className="drawer-section-actions">
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onEditAccountConfig(domain.accountId)}
                    >
                      <Icon name="pencil" size={13} /> 编辑账号配置
                    </button>
                  </div>
                ) : null}
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">最近操作</div>
                {domain.recentOperations.length === 0 ? (
                  <div className="callout">还没有通过本面板变更过这个域名。</div>
                ) : (
                  <div className="ops-list">
                    {domain.recentOperations.map((recent) => (
                      <div className="op-row" key={recent.id}>
                        <strong>{OPERATION_ACTION_LABELS[recent.action] ?? "操作"}</strong>
                        <span>
                          {OPERATION_STATUS_LABELS[recent.status] ?? recent.status} ·{" "}
                          {formatDateLong(recent.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="drawer-section">
                <details className="raw">
                  <summary>原始字段（排障用）</summary>
                  <pre>{JSON.stringify(domain.flags, null, 2)}</pre>
                </details>
              </section>
            </>
          ) : null}
        </div>
        {domain ? (
          <div className="drawer-footer">
            {nsMode === "edit" ? (
              <button
                className="btn btn-primary"
                type="button"
                disabled={previewMutation.isPending}
                onClick={() => void saveNameservers()}
              >
                <Icon name="check" size={15} />{" "}
                {previewMutation.isPending ? "正在生成确认…" : "保存名称服务器"}
              </button>
            ) : null}
            {nsMode === "confirm" ? (
              <button
                className="btn btn-primary"
                type="button"
                disabled={applyMutation.isPending || (needsDnssecAck && !dnssecAck)}
                onClick={() => void confirmApply()}
              >
                <Icon name="network" size={15} />{" "}
                {applyMutation.isPending ? "正在提交…" : "确认执行"}
              </button>
            ) : null}
            {nsMode === "running" ? (
              <button className="btn btn-primary" type="button" disabled>
                <Icon name="loader" size={15} className="spin" /> 执行中…
              </button>
            ) : null}
            {nsMode === "done" ? (
              <button className="btn btn-primary" type="button" onClick={finishResults}>
                完成
              </button>
            ) : null}
            {nsMode === "view" || nsMode === "done" ? (
              <>
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => void copy(domain.name)}
                >
                  <Icon name="copy" size={15} /> 复制域名
                </button>
                <DomainWebsiteLink
                  domainName={domain.name}
                  className="btn btn-secondary"
                  ariaLabel={`打开网站 ${domain.name}`}
                >
                  <Icon name="externalLink" size={15} /> 打开网站
                </DomainWebsiteLink>
              </>
            ) : null}
            {nsMode === "edit" ? (
              <button className="btn btn-secondary" type="button" onClick={resetNameservers}>
                取消
              </button>
            ) : null}
            {nsMode === "confirm" ? (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setDnssecAck(false);
                  setNsMode("edit");
                }}
              >
                返回修改
              </button>
            ) : null}
            {nsMode === "running" ? (
              <button className="btn btn-secondary" type="button" onClick={onClose}>
                关闭
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
