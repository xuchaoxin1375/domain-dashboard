import {
  type DomainMatchResponse,
  normalizeDomainName,
  type WhoisLookupResult,
  type WhoisTerminalStatus,
} from "@domain-dashboard/shared";

export interface RegistryReferenceCandidate {
  /** Trimmed applied search query. */
  input: string;
  /** Normalized candidate used for local and registry lookup. */
  normalized: string;
  /** True when normalization changed the applied query. */
  transformed: boolean;
}

/**
 * Derive the domain-page registry reference candidate from the applied search query.
 * Requires a non-empty normalized value with a dot and at most 300 characters.
 */
export function deriveRegistryReferenceCandidate(
  rawQuery: string | null | undefined,
): RegistryReferenceCandidate | null {
  const input = rawQuery?.trim() ?? "";
  if (!input) return null;
  const normalized = normalizeDomainName(input);
  if (!normalized) return null;
  if (normalized.length > 300 || !normalized.includes(".")) return null;
  return {
    input,
    normalized,
    transformed: normalized !== input,
  };
}

export type RegistryReferenceLocalStage = "initial" | "result";

export type RegistryReferenceLocalView =
  | {
      kind: "pending";
      domain: string;
      message: string;
    }
  | {
      kind: "error";
      domain: string;
      message: string;
      detail: string | null;
      retrying: boolean;
    }
  | {
      kind: "missing";
      domain: string;
      message: string;
      note: string;
    }
  | {
      kind: "hit";
      domain: string;
      message: string;
      count: number;
      primaryId: string;
      itemIds: string[];
    };

export interface RegistryReferenceLocalQueryState {
  status: "pending" | "success" | "error";
  data?: DomainMatchResponse | null;
  errorMessage?: string | null;
  isFetching?: boolean;
}

/**
 * Map the local `/domains/match` query state into panel guidance.
 * Local lookup failures never become a "not listed" conclusion.
 */
export function describeRegistryReferenceLocalMatch(
  domain: string,
  stage: RegistryReferenceLocalStage,
  query: RegistryReferenceLocalQueryState,
): RegistryReferenceLocalView {
  if (query.status === "pending") {
    return {
      kind: "pending",
      domain,
      message: "正在核对本地收录状态…",
    };
  }
  if (query.status === "error") {
    return {
      kind: "error",
      domain,
      message: "暂时无法核对本地收录状态",
      detail: query.errorMessage?.trim() || null,
      retrying: query.isFetching === true,
    };
  }

  const items = query.data?.items ?? [];
  if (items.length > 0) {
    const itemIds = items.map((item) => item.id);
    const count = items.length;
    return {
      kind: "hit",
      domain,
      message:
        stage === "initial"
          ? `本地已收录（当前搜索/分类/筛选未显示）：${domain}，共 ${count} 条本地记录`
          : `本地已收录 ${domain}（${count} 条记录）`,
      count,
      primaryId: itemIds[0] as string,
      itemIds,
    };
  }
  return {
    kind: "missing",
    domain,
    message:
      stage === "initial"
        ? `本地列表未收录该域名（按 ${domain} 核对）`
        : "本地列表未收录该域名；本次仅在页面内展示参考，不会写入本地列表",
    note: "本地未收录不代表域名未注册。",
  };
}

export const REGISTRY_REFERENCE_REGISTERED_DISCLAIMER =
  "来自注册局公开数据，可能有延迟，仅作参考，不替代注册商同步/写入确认；不会加入本地列表。";
export const REGISTRY_REFERENCE_NOT_REGISTERED_TITLE = "注册局返回未注册";
export const REGISTRY_REFERENCE_NOT_REGISTERED_BODY =
  "可能尚未注册、已过期删除，或注册局未返回有效记录；本地搜索无结果不等于未注册，也不会加入本地列表。";
export const REGISTRY_REFERENCE_INVALID_TITLE = "输入不是有效可注册域名，未发起注册局网络查询";
export const REGISTRY_REFERENCE_INVALID_BODY =
  "请修改搜索词或清除搜索后重新核对域名，不会自动重试。";
export const REGISTRY_REFERENCE_UNCERTAIN_TITLE = "无法确认域名状态";

export interface RegistryReferenceResultAlert {
  tone: "warning" | "danger";
  title: string;
  body: string;
}

export interface RegistryReferenceResultView {
  status: WhoisTerminalStatus;
  domain: string;
  normalizedNotice: string | null;
  alert: RegistryReferenceResultAlert | null;
  disclaimer: string | null;
  showRefresh: boolean;
  showWhoisPageLink: boolean;
  showLocalAssociation: boolean;
  announce: string;
}

export interface RegistryReferenceResultContext {
  input: string;
  normalized: string;
}

type RegistryReferenceResultInput = Pick<
  WhoisLookupResult,
  "status" | "domain" | "errorMessage" | "errorCode"
>;

/**
 * Map `/whois/lookup` results into read-only presentation rules.
 * Only an explicit `not_registered` result may state that the registry returned no registration.
 */
export function describeRegistryReferenceResult(
  result: RegistryReferenceResultInput,
  context: RegistryReferenceResultContext,
): RegistryReferenceResultView {
  const domain = result.domain;
  const normalizedNotice = domain !== context.input ? `已按注册局查询口径归一化为 ${domain}` : null;

  switch (result.status) {
    case "registered":
      return {
        status: result.status,
        domain,
        normalizedNotice,
        alert: null,
        disclaimer: REGISTRY_REFERENCE_REGISTERED_DISCLAIMER,
        showRefresh: true,
        showWhoisPageLink: true,
        showLocalAssociation: true,
        announce: `已获取 ${domain} 的注册局参考结果：已注册。`,
      };
    case "not_registered":
      return {
        status: result.status,
        domain,
        normalizedNotice,
        alert: {
          tone: "warning",
          title: REGISTRY_REFERENCE_NOT_REGISTERED_TITLE,
          body: REGISTRY_REFERENCE_NOT_REGISTERED_BODY,
        },
        disclaimer: null,
        showRefresh: true,
        showWhoisPageLink: true,
        showLocalAssociation: true,
        announce: `已获取 ${domain} 的注册局参考结果：注册局返回未注册。`,
      };
    case "invalid":
      return {
        status: result.status,
        domain,
        normalizedNotice,
        alert: {
          tone: "warning",
          title: REGISTRY_REFERENCE_INVALID_TITLE,
          body: REGISTRY_REFERENCE_INVALID_BODY,
        },
        disclaimer: null,
        showRefresh: false,
        showWhoisPageLink: false,
        showLocalAssociation: false,
        announce: `注册局参考查询未执行：${REGISTRY_REFERENCE_INVALID_TITLE}。`,
      };
    case "timeout":
    case "failed":
      return {
        status: result.status,
        domain,
        normalizedNotice,
        alert: {
          tone: "danger",
          title: REGISTRY_REFERENCE_UNCERTAIN_TITLE,
          body:
            result.status === "timeout"
              ? "本次注册局查询超时，未得到可用于判断域名状态的有效结果；请稍后手动重试。"
              : "本次注册局查询失败，未得到可用于判断域名状态的有效结果；请稍后手动重试。",
        },
        disclaimer: null,
        showRefresh: true,
        showWhoisPageLink: true,
        showLocalAssociation: true,
        announce: `注册局参考查询未能确认 ${domain} 的域名状态。`,
      };
  }
}

/** Deterministic lookup results that can replace an existing result on refresh. */
export function isSuccessfulWhoisReferenceResult(
  result: Pick<WhoisLookupResult, "status">,
): boolean {
  return result.status === "registered" || result.status === "not_registered";
}

/** Build the message shown when a manual refresh fails and the previous result is retained. */
export function describeRegistryReferenceRefreshFailure(
  result: Pick<WhoisLookupResult, "status" | "errorMessage" | "errorCode">,
): string {
  const message =
    result.errorMessage?.trim() ||
    (result.status === "timeout"
      ? "注册局查询超时"
      : result.status === "invalid"
        ? "域名输入无效"
        : "注册局查询失败");
  const code = result.errorCode?.trim();
  return code ? `${message}（错误码：${code}）` : message;
}
