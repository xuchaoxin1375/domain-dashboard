import {
  batchCount,
  type DomainSummary,
  isDnssecRiskCode,
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
  type NameserverPlan,
} from "@domain-dashboard/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../api/client.js";
import { useCreateNameserverBatch, usePlanNameservers } from "../api/queries.js";
import { Icon } from "../lib/icons.js";
import { createIdempotencyKey } from "../lib/ids.js";
import { batchErrorMessage } from "../lib/nameserver-batches.js";
import { validateTargetNameservers } from "../lib/nameservers.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { Dialog } from "./Dialog.js";
import { StatusBadge } from "./StatusBadge.js";
import { useToast } from "./ToastProvider.js";

const PRESETS = [
  { label: "示例：EdgeHost DNS", hosts: ["ns1.edgehost.net", "ns2.edgehost.net"] },
  {
    label: "示例：Northwind DNS",
    hosts: ["ns1.northwind-dns.com", "ns2.northwind-dns.com", "ns3.northwind-dns.com"],
  },
];

function Stepper({ step }: { step: number }) {
  const labels = ["目标名称服务器", "确认执行计划"];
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

export interface NameserverChangeDialogProps {
  open: boolean;
  onClose: () => void;
  selectedIds: readonly string[];
  selectedDomains: readonly DomainSummary[];
  detailsLoading: boolean;
  detailsError: boolean;
  onRetryDetails: () => void;
}

export function NameserverChangeDialog({
  open,
  onClose,
  selectedIds,
  selectedDomains,
  detailsLoading,
  detailsError,
  onRetryDetails,
}: NameserverChangeDialogProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [step, setStep] = useState(1);
  const [targets, setTargets] = useState<string[]>(["", ""]);
  const [targetErrors, setTargetErrors] = useState<Record<number, string>>({});
  const [generalError, setGeneralError] = useState("");
  const [createError, setCreateError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [dnssecConfirm, setDnssecConfirm] = useState(false);
  const [plan, setPlan] = useState<NameserverPlan | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStepRef = useRef(step);
  const planMutation = usePlanNameservers();
  const createBatchMutation = useCreateNameserverBatch();

  const selectedCount = selectedIds.length;
  const overLimit = selectedCount > MAX_NAMESERVER_SELECTION;
  const hasLiveSelection = selectedDomains.some((domain) => domain.accountKind === "live");
  const summaryEligible = selectedDomains.length;
  const plannedBatches = batchCount(detailsLoading ? 0 : summaryEligible);
  const overBatch = !detailsLoading && summaryEligible > MAX_NAMESERVER_BATCH;
  const busy = planMutation.isPending || createBatchMutation.isPending;
  const requiredDnssecRiskCodes = useMemo(
    () =>
      plan
        ? [
            ...new Set(
              plan.items
                .filter((item) => item.eligible)
                .flatMap((item) => item.riskCodes)
                .filter((code) => isDnssecRiskCode(code)),
            ),
          ]
        : [],
    [plan],
  );
  const needsDnssecAck = requiredDnssecRiskCodes.length > 0;

  // Reset while closed so the next open always starts clean (and the first input is
  // mounted when Dialog restores initial focus).
  useEffect(() => {
    if (open) return;
    setStep(1);
    setTargets(["", ""]);
    setTargetErrors({});
    setGeneralError("");
    setCreateError("");
    setConfirm(false);
    setDnssecConfirm(false);
    setPlan(null);
    previousStepRef.current = 1;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    const heading = stepHeadingRef.current;
    if (!heading) return;
    const body = heading.closest(".modal-body");
    if (body instanceof HTMLElement) body.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }, [open, step]);

  function requestClose() {
    if (busy) return;
    onClose();
  }

  async function createPlan() {
    if (busy) return;
    const validation = validateTargetNameservers(targets);
    setTargetErrors(validation.errors);
    setGeneralError(validation.general);
    if (validation.general || Object.keys(validation.errors).length > 0) return;
    try {
      const result = await planMutation.mutateAsync({
        domainIds: [...selectedIds],
        targetNameservers: validation.values,
      });
      setPlan(result);
      setConfirm(false);
      setDnssecConfirm(false);
      setCreateError("");
      setStep(2);
    } catch (error) {
      setGeneralError(batchErrorMessage(error, "生成执行计划失败，请稍后重试。"));
    }
  }

  async function execute() {
    if (!plan || !confirm || (needsDnssecAck && !dnssecConfirm) || busy) return;
    setCreateError("");
    try {
      const batch = await createBatchMutation.mutateAsync({
        input: {
          domainIds: [...selectedIds],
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

  const planDisabled = summaryEligible === 0 || overLimit || detailsLoading || detailsError || busy;
  const planDisabledReason = overLimit
    ? `一次最多选择 ${MAX_NAMESERVER_SELECTION} 个域名`
    : detailsLoading
      ? "正在读取已选域名"
      : detailsError
        ? "部分已选域名无法读取"
        : summaryEligible === 0
          ? "没有可变更域名"
          : undefined;

  const createDisabled =
    !confirm ||
    (needsDnssecAck && !dnssecConfirm) ||
    !plan ||
    plan.summary.eligible === 0 ||
    busy ||
    plannedBatches === 0;

  const footer =
    step === 1 ? (
      <>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={requestClose}>
          取消
        </button>
        <div className="wizard-footer-actions">
          <button
            className="btn btn-primary"
            type="button"
            disabled={planDisabled}
            title={planDisabledReason}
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
      </>
    ) : plan ? (
      <>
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
          <button
            className="btn btn-ghost"
            type="button"
            disabled={createBatchMutation.isPending}
            onClick={() => setStep(1)}
          >
            <Icon name="arrowLeft" size={15} /> 上一步修改
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={createDisabled}
            title={
              !confirm
                ? "请先勾选确认项"
                : needsDnssecAck && !dnssecConfirm
                  ? "请先确认 DNSSEC 风险"
                  : undefined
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
      </>
    ) : null;

  return (
    <Dialog
      open={open}
      onClose={requestClose}
      title="变更名称服务器"
      subtitle={`本次为已选 ${selectedCount} 个域名变更 NS；先确认影响，再创建批次执行。真实账号会调用注册商 API 并回读结果。`}
      width={1080}
      className="ns-change-dialog"
      closeDisabled={busy}
      initialFocusRef={stepHeadingRef}
      footer={footer}
    >
      <div className="ns-change-dialog-body">
        <Stepper step={step} />
        <div className="wizard-layout">
          <div className="wizard-main">
            {step === 1 ? (
              <section aria-labelledby="ns-change-step-target-title">
                <div className="wizard-card-head">
                  <h2
                    id="ns-change-step-target-title"
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="wizard-card-title"
                  >
                    填写目标名称服务器
                  </h2>
                  <p className="wizard-card-sub">
                    2–6 个合法 FQDN；Hostinger 域名最多 4 个，Ultahost 域名最多 5 个，Wix 仅支持恰好
                    2 个。小写、去重、不接受 IP。变更后 DNS 托管将切换。Ultahost
                    不返回当前名称服务器，写入后也无法回读确认。
                  </p>
                </div>
                <div className="wizard-card-body">
                  {detailsLoading ? (
                    <div className="callout" style={{ marginBottom: 14 }}>
                      <Icon name="loader" size={14} className="spin" /> 正在读取已选域名…
                    </div>
                  ) : null}
                  {detailsError ? (
                    <div className="inline-error" style={{ marginBottom: 14 }}>
                      <Icon name="alert" size={15} />
                      <span>部分已选域名无法读取。</span>
                      <button className="btn-link" type="button" onClick={onRetryDetails}>
                        重试读取
                      </button>
                    </div>
                  ) : null}
                  {overLimit ? (
                    <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                      <Icon name="alert" size={15} />
                      <div>
                        <strong>超过单次选择上限</strong>
                        <br />
                        已选 {selectedCount} 个域名，一次最多选择 {MAX_NAMESERVER_SELECTION}{" "}
                        个域名；请关闭弹窗后在列表中减少已选域名，或分多次变更。
                      </div>
                    </div>
                  ) : overBatch ? (
                    <div className="callout" style={{ marginBottom: 14 }}>
                      <Icon name="info" size={15} />
                      <div>
                        已选 {summaryEligible} 个可变更域名，将分 {plannedBatches}{" "}
                        批执行；每批执行前都会重新预览。
                      </div>
                    </div>
                  ) : null}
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
                          <label htmlFor={`ns-change-target-${index}`}>
                            名称服务器 {index + 1}
                          </label>
                          <input
                            id={`ns-change-target-${index}`}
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
                    账号只更新本地演示数据，真实账号会写入并回读。
                  </div>
                </div>
              </section>
            ) : plan ? (
              <section aria-labelledby="ns-change-step-confirm-title">
                <div className="wizard-card-head">
                  <h2
                    id="ns-change-step-confirm-title"
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="wizard-card-title"
                  >
                    确认执行计划
                  </h2>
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
                        ? ` 其中 ${plan.summary.ineligible} 个不可变更，已跳过。`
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
              </section>
            ) : null}
          </div>

          <aside className="wizard-summary" aria-label="变更影响摘要">
            <div className="wizard-summary-head">影响摘要</div>
            <div className="wizard-summary-body">
              <div className={`summary-metric${overLimit ? " danger" : ""}`}>
                <span>已选域名</span>
                <strong>{selectedCount}</strong>
              </div>
              <div className="summary-metric">
                <span>可变更</span>
                <strong>{detailsLoading ? "…" : summaryEligible}</strong>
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
                    ? `目标 NS 校验通过后生成执行计划；当前域名列表已选 ${selectedCount} 个域名。`
                    : "确认后创建批次并打开执行详情；批次进度保存在服务端，剩余批次可回到详情页继续。"}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </Dialog>
  );
}
