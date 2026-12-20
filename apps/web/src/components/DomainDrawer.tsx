import {
  type DomainDetail,
  type NameserverPreview,
  PROVIDER_AUTO_RENEW_KNOWN,
  PROVIDER_LABELS,
  PROVIDER_LOCK_KNOWN,
  PROVIDER_NAMESERVER_LIMITS,
  type WhoisLookupResult,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client.js";
import {
  useApplyNameservers,
  useDomain,
  useDomainWhoisLookup,
  useOperation,
  usePreviewNameservers,
} from "../api/queries.js";
import { formatDateLong, formatDateTime, splitDomain } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { createIdempotencyKey } from "../lib/ids.js";
import { formatOperationItemError } from "../lib/nameserver-batches.js";
import { validateTargetNameservers } from "../lib/nameservers.js";
import {
  describeRegistryNameserverReference,
  needsRegistryNameserverReference,
  type RegistryNameserverReference,
} from "../lib/registry-ns.js";
import { useMediaQuery } from "../lib/use-media.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";
import { useToast } from "./ToastProvider.js";
import { WhoisDetails } from "./WhoisDetails.js";

type NsMode = "view" | "edit" | "confirm" | "running" | "done";

const PUSH_DRAWER_QUERY = "(min-width: 1200px)";

const OPERATION_STATUS_LABELS: Record<string, string> = {
  queued: "排队中",
  running: "执行中",
  succeeded: "成功",
  partial: "部分成功",
  failed: "失败",
  interrupted: "已中断",
  unknown: "未确认",
  skipped: "未执行",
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
  reference: RegistryNameserverReference | null;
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
          {reference?.cached ? <span className="kind-badge">缓存命中</span> : null}
          <span className="field-help">可能有延迟</span>
        </span>
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          style={{ marginLeft: "auto" }}
          disabled={buttonDisabled}
          onClick={onRefresh}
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
          <span>查询于 {formatDateTime(reference.fetchedAt)}</span>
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
        来自注册局 WHOIS/RDAP，可能有延迟，不能替代注册商回读或作为写入确认依据。
      </div>
    </div>
  );
}

export function DomainDrawer({
  domainId,
  onClose,
}: {
  domainId: string | null;
  onClose: () => void;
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
  const writable = domain?.accountMode === "read_write";
  const maxNameservers =
    domain?.provider === "hostinger"
      ? 4
      : domain
        ? (PROVIDER_NAMESERVER_LIMITS[domain.provider]?.max ?? 6)
        : 6;
  const nameserversKnown = domain?.flags.nameserversKnown !== false;
  const [nsMode, setNsMode] = useState<NsMode>("view");
  const [nsValues, setNsValues] = useState<string[]>([]);
  const [nsErrors, setNsErrors] = useState<Record<number, string>>({});
  const [nsGeneralError, setNsGeneralError] = useState("");
  const [preview, setPreview] = useState<NameserverPreview | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const previewMutation = usePreviewNameservers();
  const applyMutation = useApplyNameservers();
  const operation = useOperation(operationId);
  const whoisLookup = useDomainWhoisLookup();
  const [whoisResult, setWhoisResult] = useState<WhoisLookupResult | null>(null);
  const [whoisError, setWhoisError] = useState("");
  const [whoisPending, setWhoisPending] = useState(false);
  const whoisRequestRef = useRef(0);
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
    setOperationId(null);
    completedOperationRef.current = null;
    autoEditRef.current = null;
    whoisRequestRef.current += 1;
    autoWhoisRef.current = null;
    setWhoisResult(null);
    setWhoisError("");
    setWhoisPending(false);
  }, [domainId]);

  useEffect(() => {
    if (!domain || !writable) return;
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
  }, [domain, writable, maxNameservers]);

  const operationStatus = operation.data?.status;
  useEffect(() => {
    if (!operationId || !operationStatus) return;
    if (!["succeeded", "partial", "failed", "interrupted"].includes(operationStatus)) return;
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
    try {
      await navigator.clipboard.writeText(value);
      notify("ok", "已复制", value);
    } catch {
      notify("bad", "复制失败", "请手动选择文本复制。");
    }
  }

  const queryWhois = useCallback(
    async (refresh: boolean) => {
      if (!domain) return;
      const requestedId = domain.id;
      const requestId = ++whoisRequestRef.current;
      setWhoisPending(true);
      setWhoisError("");
      try {
        const result = await whoisLookup.mutateAsync({ id: requestedId, refresh });
        if (whoisRequestRef.current !== requestId) return;
        setWhoisResult(result);
      } catch (error) {
        if (whoisRequestRef.current !== requestId) return;
        setWhoisError(error instanceof ApiError ? error.message : "查询失败，请稍后重试。");
      } finally {
        if (whoisRequestRef.current === requestId) setWhoisPending(false);
      }
    },
    [domain, whoisLookup],
  );

  useEffect(() => {
    if (!domain || !needsRegistryNameserverReference(domain.flags)) return;
    if (autoWhoisRef.current === domain.id) return;
    autoWhoisRef.current = domain.id;
    void queryWhois(false);
  }, [domain, queryWhois]);

  function resetNameservers() {
    if (!domain) return;
    setNsValues(editableNameservers(domain, maxNameservers));
    setNsErrors({});
    setNsGeneralError("");
    setPreview(null);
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
        setNsGeneralError("该域名当前不可变更，请检查账号模式或域名状态。");
        return;
      }
      setPreview(result);
      setNsMode("confirm");
    } catch (error) {
      setNsGeneralError(error instanceof ApiError ? error.message : "预览失败，请稍后重试。");
    }
  }

  async function confirmApply() {
    if (!preview) return;
    try {
      const result = await applyMutation.mutateAsync({
        input: { previewId: preview.id, confirmed: true },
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
    setOperationId(null);
    completedOperationRef.current = null;
    setNsMode("edit");
  }

  const split = domain ? splitDomain(domain.name, domain.tld) : null;
  const showRegistryReference = domain ? needsRegistryNameserverReference(domain.flags) : false;
  const registryReference = describeRegistryNameserverReference(
    whoisResult,
    whoisResult ? "" : whoisError,
  );
  const registryRefreshError = whoisResult && whoisError ? whoisError : "";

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
                <span>{domain.accountMode === "read_write" ? "可写" : "只读"}</span>
              </div>
            ) : null}
          </div>
          <button className="icon-btn" type="button" aria-label="关闭域名详情" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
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
              {!writable ? (
                <div className="alert alert-info" style={{ marginBottom: 16 }}>
                  <Icon name="lock" size={16} />
                  <div>
                    <strong>此账号为只读</strong>
                    <br />
                    可以查看域名，但不能通过面板变更名称服务器。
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
                    预览无法比较旧值，提交后也无法回读验证，操作结果会标记为“未确认”。最多支持 5
                    个名称服务器。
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
                      PROVIDER_AUTO_RENEW_KNOWN[domain.provider]
                        ? domain.autoRenew
                          ? "开启"
                          : "关闭"
                        : "—",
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
                        : "当前名称服务器未知（Ultahost API 不返回）。"}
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
                        : "保存后会先显示一次确认；确认后提交到注册商。Ultahost 不提供回读接口，结果会标记为“未确认”。"}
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
                              : "当前名称服务器未知（Ultahost API 不返回）。"}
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
                            : operation.data.status === "partial"
                              ? "alert-warning"
                              : "alert-danger"
                        }`}
                      >
                        <Icon
                          name={operation.data.status === "succeeded" ? "checkCircle" : "alert"}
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
                    onRefresh={() => void queryWhois(Boolean(whoisResult))}
                    onCopy={(value) => void copy(value)}
                  />
                ) : null}
              </section>
              <section className="drawer-section">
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
                      disabled={whoisPending}
                      onClick={() => void queryWhois(Boolean(whoisResult))}
                    >
                      <Icon
                        name={whoisPending ? "loader" : whoisResult ? "refresh" : "search"}
                        size={13}
                        className={whoisPending ? "spin" : undefined}
                      />
                      {whoisPending ? "查询中…" : whoisResult ? "重新查询" : "查询"}
                    </button>
                  </span>
                </div>
                {!whoisResult && !whoisPending && !whoisError ? (
                  <div className="callout">
                    尚未查询该域名的注册局数据。通过 WHOIS / RDAP
                    查询注册局、注册商、关键日期、状态与名称服务器，不修改任何配置。
                  </div>
                ) : null}
                {whoisPending && !whoisResult ? (
                  <div className="callout">
                    <Icon name="loader" size={14} className="spin" /> 正在查询注册局数据…
                  </div>
                ) : null}
                {whoisError ? (
                  <div
                    className="alert alert-warning"
                    style={{ marginBottom: whoisResult ? 8 : 0 }}
                    role="alert"
                  >
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>查询未完成</strong>
                      <br />
                      {whoisError}
                    </div>
                  </div>
                ) : null}
                {whoisResult ? <WhoisDetails result={whoisResult} raw={whoisResult.raw} /> : null}
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">账号</div>
                <div className="account-line">
                  <ProviderBadge provider={domain.provider} />
                  <div className="account-line-copy">
                    <strong>{domain.accountLabel}</strong>
                    <span>
                      {domain.accountMode === "read_write" ? "可写" : "只读"} · {domain.accountId}
                    </span>
                  </div>
                  <AccountStatusBadge
                    status={domain.accountStatus}
                    accountBlocked={domain.accountBlocked}
                  />
                </div>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title">最近操作</div>
                {domain.recentOperations.length === 0 ? (
                  <div className="callout">还没有通过本面板变更过这个域名。</div>
                ) : (
                  <div className="ops-list">
                    {domain.recentOperations.map((recent) => (
                      <div className="op-row" key={recent.id}>
                        <strong>名称服务器变更</strong>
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
                disabled={applyMutation.isPending}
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
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => void copy(domain.name)}
              >
                <Icon name="copy" size={15} /> 复制域名
              </button>
            ) : null}
            {nsMode === "edit" ? (
              <button className="btn btn-secondary" type="button" onClick={resetNameservers}>
                取消
              </button>
            ) : null}
            {nsMode === "confirm" ? (
              <button className="btn btn-secondary" type="button" onClick={() => setNsMode("edit")}>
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
