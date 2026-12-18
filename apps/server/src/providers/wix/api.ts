import type { Credentials } from "../../security/credentials.js";

const DEFAULT_BASE_URL = "https://www.wixapis.com";
const REQUEST_TIMEOUT_MS = 20_000;

export interface WixTimestamp {
  seconds?: string | number;
  nanos?: number;
}

export interface WixRegisteredDomain {
  id?: string;
  domain?: string;
  createdDate?: string | WixTimestamp;
  updatedDate?: string | WixTimestamp;
  revision?: string | number;
  nameServers?: string[];
  icannVerification?: {
    status?: string;
    pending?: {
      deactivationDate?: string | WixTimestamp;
      pendingEmails?: string[];
    };
    deactivated?: {
      unverifiedEmails?: string[];
    };
    verified?: unknown;
  };
  addons?: {
    privacy?: { enabled?: boolean };
    dnssec?: { enabled?: boolean };
    insurance?: { enabled?: boolean; activated?: boolean };
  };
  tldData?: { tldType?: string; [key: string]: unknown };
  [key: string]: unknown;
}

export class WixApiError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus: number,
    message: string,
    readonly apiCode: string | null = null,
  ) {
    super(message);
    this.name = "WixApiError";
  }
}

export function wixBaseUrl(): string {
  return (process.env.WIX_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeText(value: unknown, maxLength = 200): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

interface WixRequestOptions extends RequestInit {
  fallbackMessage?: string;
}

function errorFromResponse(
  status: number,
  body: Record<string, unknown>,
  fallbackMessage?: string,
): WixApiError {
  const details = asObject(body.details);
  const applicationError = asObject(details.applicationError);
  const apiCode = safeText(applicationError.code, 120);
  const detail =
    safeText(applicationError.description) ??
    safeText(body.message) ??
    safeText(applicationError.message);

  if (status === 401) {
    return new WixApiError("PROVIDER_AUTH", status, "Wix API Key 无效或已失效。", apiCode);
  }
  if (
    status === 403 ||
    apiCode?.includes("PERMISSION_DENIED") ||
    apiCode?.includes("DOMAIN_PERMISSION_DENIED")
  ) {
    return new WixApiError(
      "PROVIDER_AUTH",
      status,
      "Wix API Key 缺少 Domains（Manage Domains）权限，或无权访问该账号。",
      apiCode,
    );
  }
  if (status === 404 || apiCode === "DOMAINS_NOT_FOUND") {
    return new WixApiError("DOMAIN_NOT_FOUND", status, "域名不存在或不属于该 Wix 账号。", apiCode);
  }
  if (status === 429) {
    return new WixApiError("PROVIDER_RATE_LIMITED", status, "Wix API 限流，请稍后重试。", apiCode);
  }
  if (status >= 500) {
    return new WixApiError("PROVIDER_ERROR", status, detail ?? `Wix API 返回 ${status}。`, apiCode);
  }
  return new WixApiError(
    "PROVIDER_REJECTED",
    status,
    detail ?? fallbackMessage ?? `Wix API 拒绝了请求（HTTP ${status}）。`,
    apiCode,
  );
}

async function wixRequest<T>(
  credentials: Credentials,
  method: "GET" | "PATCH",
  path: string,
  options: WixRequestOptions = {},
): Promise<T> {
  const apiKey = credentials.apiKey.trim();
  const accountId = credentials.accountId?.trim() ?? "";
  if (!apiKey) {
    throw new WixApiError("PROVIDER_AUTH", 401, "缺少 Wix API Key。");
  }
  if (!accountId) {
    throw new WixApiError("PROVIDER_AUTH", 401, "缺少 Wix Account ID。");
  }

  const { fallbackMessage, ...init } = options;
  const headers = new Headers(init.headers);
  headers.set("Authorization", apiKey);
  headers.set("wix-account-id", accountId);
  headers.set("Accept", "application/json");
  headers.set("User-Agent", "domain-dashboard/0.2.1");
  if (init.body) headers.set("Content-Type", "application/json");

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch(`${wixBaseUrl()}${path}`, {
      ...init,
      method,
      headers,
      signal,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "Wix API 请求超时。"
        : "无法连接 Wix API，请检查网络或代理。";
    throw new WixApiError("PROVIDER_UNAVAILABLE", 0, message);
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text.trim() ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  const body = asObject(parsed);

  if (!response.ok) {
    throw errorFromResponse(response.status, body, fallbackMessage);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new WixApiError("PROVIDER_ERROR", response.status, "Wix API 返回了无法解析的响应。");
  }
  return parsed as T;
}

export async function getWixRegisteredDomain(
  credentials: Credentials,
  domain: string,
  init: RequestInit = {},
): Promise<WixRegisteredDomain> {
  const payload = await wixRequest<{ registeredDomain?: unknown }>(
    credentials,
    "GET",
    `/domains/v1/registered-domains/${encodeURIComponent(domain)}`,
    init,
  );
  const registeredDomain = payload.registeredDomain;
  if (
    !registeredDomain ||
    typeof registeredDomain !== "object" ||
    Array.isArray(registeredDomain)
  ) {
    throw new WixApiError("PROVIDER_ERROR", 200, "Wix API 响应缺少 registeredDomain。");
  }
  return registeredDomain as WixRegisteredDomain;
}

export async function updateWixNameservers(
  credentials: Credentials,
  domain: string,
  nameservers: string[],
  init: RequestInit = {},
): Promise<WixRegisteredDomain> {
  const payload = await wixRequest<{ registeredDomain?: unknown }>(
    credentials,
    "PATCH",
    `/domains/v1/registered-domains/${encodeURIComponent(domain)}`,
    {
      ...init,
      fallbackMessage:
        "Wix 拒绝了名称服务器更新；域名可能已停放、停用、过期或在转移中，或名称服务器不合法。",
      body: JSON.stringify({
        registeredDomain: { domain, nameServers: nameservers },
        fieldMask: "nameServers",
      }),
    },
  );
  const registeredDomain = payload.registeredDomain;
  if (
    !registeredDomain ||
    typeof registeredDomain !== "object" ||
    Array.isArray(registeredDomain)
  ) {
    throw new WixApiError("PROVIDER_ERROR", 200, "Wix API 响应缺少 registeredDomain。");
  }
  return registeredDomain as WixRegisteredDomain;
}
