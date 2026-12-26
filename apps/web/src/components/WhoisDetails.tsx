import type {
  RegistryDomainSnapshot,
  WhoisAttemptPhase,
  WhoisBatchItem,
  WhoisLookupResult,
  WhoisRaw,
} from "@domain-dashboard/shared";
import type { ReactNode } from "react";
import { formatDateLong, formatDateTime, formatDuration } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { WhoisStatusBadge } from "./WhoisStatusBadge.js";

type WhoisDisplayResult = WhoisLookupResult | WhoisBatchItem | RegistryDomainSnapshot;

const ATTEMPT_PHASE_LABELS: Record<WhoisAttemptPhase, string> = {
  rdap_bootstrap: "RDAP Bootstrap",
  rdap: "RDAP 查询",
  rdap_link: "RDAP 链接跟随",
  iana: "IANA WHOIS 发现",
  whois: "WHOIS 查询",
};

function safeExternalUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function websiteValue(value: string | null): ReactNode {
  if (!value) return "—";
  const href = safeExternalUrl(value);
  if (!href) return <span className="mono">{value}</span>;
  return (
    <a className="link-button mono" href={href} target="_blank" rel="noreferrer noopener">
      {value}
    </a>
  );
}

function emailValue(value: string | null): ReactNode {
  if (!value) return "—";
  return (
    <a className="link-button mono" href={`mailto:${encodeURI(value)}`}>
      {value}
    </a>
  );
}

function dateValue(value: string | null): ReactNode {
  return <span title={value ?? undefined}>{formatDateLong(value)}</span>;
}

function formatAttemptDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} 秒`;
}

export function WhoisDetails({
  result,
  raw,
}: {
  result: WhoisDisplayResult;
  raw?: WhoisRaw | null;
}) {
  const isRegistered = result.status === "registered";
  const isNotRegistered = result.status === "not_registered";
  const cached = "cached" in result ? result.cached : false;
  const terminalFailure =
    result.status === "failed" || result.status === "timeout" || result.status === "invalid";
  const statusDescriptions = result.statusDetails.filter((detail) => detail.description);
  const showUnicodeName =
    Boolean(result.unicodeName) &&
    result.unicodeName?.toLowerCase() !== result.domain.toLowerCase();
  const showPunycodeName =
    Boolean(result.punycodeName) &&
    result.punycodeName?.toLowerCase() !== result.domain.toLowerCase();
  const facts: Array<[string, ReactNode]> = isRegistered
    ? [
        ["注册商", result.registrar ?? "—"],
        ["IANA ID", result.registrarIanaId ?? "—"],
        ["注册局", result.registry ?? "—"],
        ["经销商", result.reseller ?? "—"],
        ["顶级域", result.tld ?? "—"],
        ["注册商网站", websiteValue(result.registrarUrl)],
        ["注册商邮箱", emailValue(result.registrarEmail)],
        ["注册商电话", result.registrarPhone ?? "—"],
        ["注册商地址", result.registrarAddress ?? "—"],
        ["注册时间", dateValue(result.createdAt)],
        ["更新时间", dateValue(result.updatedAt)],
        ["到期时间", dateValue(result.expiresAt)],
        ["删除时间", dateValue(result.deletionDate)],
        ["转移锁", result.transferLock === null ? "—" : result.transferLock ? "已锁定" : "未锁定"],
        ["DNSSEC", result.dnssec === null ? "—" : result.dnssec ? "已启用" : "未启用"],
        [
          "隐私保护",
          result.privacyEnabled === null ? "—" : result.privacyEnabled ? "已开启" : "未开启",
        ],
        ["滥用邮箱", emailValue(result.abuseEmail)],
        ...(showUnicodeName && result.unicodeName
          ? [["Unicode 名称", result.unicodeName] as [string, ReactNode]]
          : []),
        ...(showPunycodeName && result.punycodeName
          ? [["Punycode 名称", result.punycodeName] as [string, ReactNode]]
          : []),
        ["WHOIS 服务器", result.whoisServer ?? "—"],
        [
          "RDAP 服务器",
          result.rdapServers.length > 0 ? (
            <div key="rdap-servers" style={{ display: "grid", gap: 2 }}>
              {result.rdapServers.map((server) => (
                <span className="mono" key={server} style={{ overflowWrap: "anywhere" }}>
                  {server}
                </span>
              ))}
            </div>
          ) : (
            "—"
          ),
        ],
      ]
    : [];

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <WhoisStatusBadge status={result.status} />
        {result.source ? (
          <span className="kind-badge">{result.source === "rdap" ? "RDAP" : "WHOIS"}</span>
        ) : null}
        {cached ? <span className="kind-badge">缓存命中</span> : null}
      </div>
      <div className="meta-line">
        <span>
          来源 {result.source === "rdap" ? "RDAP" : result.source === "whois" ? "WHOIS" : "—"}
        </span>
        <span>·</span>
        <span>查询于 {formatDateTime(result.fetchedAt)}</span>
        <span>·</span>
        <span>用时 {formatDuration(result.durationMs)}</span>
      </div>
      {result.holdStatuses.length > 0 ? (
        <div className="alert alert-warning" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>注册局状态包含 {result.holdStatuses.join("、")}</strong>
            <br />
            域名可能已被暂停解析；本查询不做 DNS 解析探测。
          </div>
        </div>
      ) : null}
      {terminalFailure ? (
        <div className="alert alert-danger" role="alert">
          <Icon name="alertCircle" size={16} />
          <div>
            <strong>{result.errorMessage ?? "查询失败，请稍后重试。"}</strong>
            {result.errorCode ? (
              <>
                <br />
                <span className="mono">错误码：{result.errorCode}</span>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      {isNotRegistered ? (
        <div className="callout">
          {result.source === "rdap"
            ? "RDAP 返回未找到记录，未返回注册商与日期信息。"
            : "WHOIS 返回未注册结论，未返回注册商与日期信息。"}
        </div>
      ) : null}
      {isRegistered ? (
        <>
          <dl className="fact-grid">
            {facts.map(([label, value]) => (
              <div className="fact" key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>
              EPP 状态
            </div>
            {result.statuses.length > 0 ? (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {(result.statusDetails.length > 0
                    ? result.statusDetails.map((detail) => ({
                        status: detail.status,
                        title: detail.description ?? detail.raw ?? detail.status,
                      }))
                    : result.statuses.map((status) => ({ status, title: status }))
                  ).map(({ status, title }) => (
                    <span
                      className="kind-badge"
                      key={status}
                      title={title}
                      style={{
                        maxWidth: "100%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {status}
                    </span>
                  ))}
                </div>
                {statusDescriptions.length > 0 ? (
                  <div className="field-help" style={{ display: "grid", gap: 4, marginTop: 8 }}>
                    {statusDescriptions.map((detail) => (
                      <div key={detail.status}>
                        <span className="mono">{detail.status}</span>：{detail.description}
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <span className="subtle">—</span>
            )}
          </div>
          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>
              名称服务器
            </div>
            {result.nameserverDetails.length > 0 ? (
              <div className="ns-list">
                {result.nameserverDetails.map((detail) => {
                  const ips = [...detail.ipv4, ...detail.ipv6];
                  return (
                    <div
                      className="ns-row"
                      key={detail.host}
                      style={
                        ips.length > 0
                          ? {
                              height: "auto",
                              minHeight: 38,
                              flexWrap: "wrap",
                              alignItems: "flex-start",
                              padding: "6px 8px 6px 10px",
                            }
                          : undefined
                      }
                    >
                      <code title={detail.host}>{detail.host}</code>
                      {ips.length > 0 ? (
                        <span
                          className="field-help mono"
                          title={ips.join(", ")}
                          style={{ flexBasis: "100%", overflowWrap: "anywhere" }}
                        >
                          IP：{ips.join(" · ")}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : result.nameservers.length > 0 ? (
              <div className="ns-list">
                {result.nameservers.map((host) => (
                  <div className="ns-row" key={host}>
                    <code title={host}>{host}</code>
                  </div>
                ))}
              </div>
            ) : (
              <span className="subtle">—</span>
            )}
          </div>
          {result.dsRecords.length > 0 ? (
            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>
                DNSSEC DS 记录
              </div>
              <div className="ns-list">
                {result.dsRecords.map((record, index) => {
                  const text = `keyTag ${record.keyTag ?? "—"} · 算法 ${
                    record.algorithm ?? "—"
                  } · 摘要类型 ${record.digestType ?? "—"} · ${record.digest ?? "—"}`;
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: DS records can repeat key tags in malformed data
                    <div className="ns-row" key={`${text}-${index}`}>
                      <code title={text}>{text}</code>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {result.warnings.length > 0 ? (
        <div className="callout">
          {result.warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </div>
      ) : null}
      {result.attempts.length > 0 ? (
        <details className="raw">
          <summary>查询尝试路径（{result.attempts.length} 步）</summary>
          <ol
            style={{
              margin: 0,
              padding: "10px 12px 10px 28px",
              display: "grid",
              gap: 8,
              fontSize: 12,
            }}
          >
            {result.attempts.map((attempt, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: attempts are an ordered network trace
              <li key={`${attempt.phase}-${attempt.server}-${attempt.durationMs}-${index}`}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <strong>{ATTEMPT_PHASE_LABELS[attempt.phase]}</strong>
                  <span className="mono" style={{ overflowWrap: "anywhere" }}>
                    {attempt.server || "—"}
                  </span>
                  <span className="kind-badge">{attempt.ok ? "成功" : "失败"}</span>
                  <span className="subtle">{formatAttemptDuration(attempt.durationMs)}</span>
                  {attempt.stage ? (
                    <span className="subtle">
                      阶段：{attempt.stage === "connect" ? "连接" : "读取"}
                      {attempt.partial ? "（响应不完整）" : ""}
                    </span>
                  ) : null}
                </div>
                {attempt.errorCode || attempt.error ? (
                  <div className="field-help" style={{ marginTop: 2, overflowWrap: "anywhere" }}>
                    {[attempt.errorCode, attempt.error].filter(Boolean).join(" · ")}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {raw ? (
        <details className="raw">
          <summary>
            原始响应（排障用）
            {raw.format === "rdap_json" ? " · RDAP JSON" : " · WHOIS 文本"}
          </summary>
          <pre>{raw.text}</pre>
        </details>
      ) : null}
    </div>
  );
}
