import type { Credentials } from "../../security/credentials.js";
import { withProviderRateLimit } from "../rate-limit.js";

const DEFAULT_BASE_URL = "https://www.namesilo.com/apibatch";
const REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_DETAIL_DELAY_MS = 1000;

/** NameSilo allows at most one request per second per IP; all accounts share this key. */
export const NAMESILO_RATE_LIMIT_KEY = "namesilo:ip";

export function namesiloDelayMs(): number {
  const value = Number(process.env.NAMESILO_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DETAIL_DELAY_MS;
}

export interface NamesiloPager {
  page?: number | string;
  pageSize?: number | string;
  total?: number | string;
}

export interface NamesiloDomainListItem {
  domain: string;
  created?: string;
  expires?: string;
  maxBid?: number | string;
}

export interface NamesiloReply {
  code: number | string;
  detail?: string;
  [key: string]: unknown;
}

export interface NamesiloDomainListReply extends NamesiloReply {
  domains?: NamesiloDomainListItem[];
  pager?: NamesiloPager;
}

export interface NamesiloNameservers {
  nameserver?: string | string[] | Array<{ nameserver?: string }>;
  [key: string]: unknown;
}

export interface NamesiloDomainInfoReply extends NamesiloReply {
  created?: string;
  expires?: string;
  status?: string;
  locked?: string | boolean;
  private?: string | boolean;
  auto_renew?: string | boolean;
  traffic_type?: string;
  email_verification_required?: string | boolean;
  portfolio?: string;
  forward_url?: string;
  forward_type?: string;
  nameservers?: NamesiloNameservers | Array<string | { nameserver?: string }> | string;
  contact_ids?: Record<string, unknown>;
}

export class NamesiloApiError extends Error {
  constructor(
    readonly code: string,
    readonly apiCode: number | null,
    message: string,
    readonly httpStatus: number = 0,
  ) {
    super(message);
    this.name = "NamesiloApiError";
  }
}

export function namesiloBaseUrl(): string {
  return (process.env.NAMESILO_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function textDetail(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function apiCodeError(code: number, detail: string): NamesiloApiError {
  if (code === 110) {
    return new NamesiloApiError("PROVIDER_AUTH", code, "NameSilo API Key 无效或已失效。", 401);
  }
  if (code === 200) {
    return new NamesiloApiError(
      "DOMAIN_NOT_FOUND",
      code,
      detail || "域名未激活，或不属于该 NameSilo 账号。",
      200,
    );
  }
  if (code === 108) {
    return new NamesiloApiError(
      "PROVIDER_REJECTED",
      code,
      detail || "NameSilo API 缺少必要参数。",
      200,
    );
  }
  return new NamesiloApiError(
    "PROVIDER_REJECTED",
    code,
    detail || `NameSilo API 返回业务码 ${code}。`,
    200,
  );
}

function httpError(status: number, detail: string): NamesiloApiError {
  if (status === 401 || status === 403) {
    return new NamesiloApiError("PROVIDER_AUTH", null, "NameSilo API Key 无效或已失效。", status);
  }
  if (status === 429) {
    return new NamesiloApiError(
      "PROVIDER_RATE_LIMITED",
      null,
      "NameSilo API 限流，请稍后重试。",
      status,
    );
  }
  if (status >= 500) {
    return new NamesiloApiError(
      "PROVIDER_ERROR",
      null,
      detail || `NameSilo API 返回 ${status}。`,
      status,
    );
  }
  return new NamesiloApiError(
    "PROVIDER_ERROR",
    null,
    detail || `NameSilo API 返回 ${status}。`,
    status,
  );
}

/**
 * 调用 NameSilo 自动化 API。所有请求都是 GET，key 放在查询参数中；
 * 错误消息只使用业务 detail 或固定文案，不拼接带 key 的 URL。
 */
export function namesiloRequest<T extends NamesiloReply>(
  credentials: Credentials,
  operation: string,
  params: Record<string, string | number | undefined> = {},
  init: RequestInit = {},
): Promise<T> {
  if (!credentials.apiKey.trim()) {
    return Promise.reject(
      new NamesiloApiError("PROVIDER_AUTH", null, "缺少 NameSilo API Key。", 401),
    );
  }
  return withProviderRateLimit(
    NAMESILO_RATE_LIMIT_KEY,
    namesiloDelayMs(),
    () => performNamesiloRequest<T>(credentials, operation, params, init),
    init.signal ?? undefined,
  );
}

async function performNamesiloRequest<T extends NamesiloReply>(
  credentials: Credentials,
  operation: string,
  params: Record<string, string | number | undefined> = {},
  init: RequestInit = {},
): Promise<T> {
  const url = new URL(`${namesiloBaseUrl()}/${operation}`);
  url.searchParams.set("version", "1");
  url.searchParams.set("type", "json");
  url.searchParams.set("key", credentials.apiKey);
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(name, String(value));
  }

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("User-Agent", "domain-dashboard/0.2.1");

  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    response = await fetch(url, {
      ...init,
      method: "GET",
      headers,
      signal,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "NameSilo API 请求超时。"
        : "无法连接 NameSilo API，请检查网络或代理。";
    throw new NamesiloApiError("PROVIDER_UNAVAILABLE", null, message);
  }

  const text = await response.text();
  let parsed: { reply?: T } | null = null;
  try {
    parsed = text.trim() ? (JSON.parse(text) as { reply?: T }) : null;
  } catch {
    parsed = null;
  }
  const reply = parsed?.reply;

  if (!response.ok) {
    const apiCode = reply ? Number(reply.code) : Number.NaN;
    if (Number.isFinite(apiCode) && apiCode !== 300) {
      throw apiCodeError(apiCode, textDetail(reply?.detail));
    }
    throw httpError(response.status, textDetail(reply?.detail));
  }

  if (!reply) {
    throw new NamesiloApiError(
      "PROVIDER_ERROR",
      null,
      "NameSilo API 返回了无法解析的响应。",
      response.status,
    );
  }
  const apiCode = Number(reply.code);
  if (!Number.isFinite(apiCode)) {
    throw new NamesiloApiError(
      "PROVIDER_ERROR",
      null,
      "NameSilo API 响应缺少有效的 reply.code。",
      response.status,
    );
  }
  if (apiCode !== 300) {
    throw apiCodeError(apiCode, textDetail(reply.detail));
  }
  return reply;
}
