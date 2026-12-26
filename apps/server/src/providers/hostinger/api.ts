import type { Credentials } from "../../security/credentials.js";
import { providerRateLimitIdentity, withProviderRateLimit } from "../rate-limit.js";

const DEFAULT_BASE_URL = "https://developers.hostinger.com";
const REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_DETAIL_DELAY_MS = 700;

/** Hostinger allows 90 requests/minute per user; 700ms (~85.7/min) keeps a safety margin. */
export function hostingerDelayMs(): number {
  const value = Number(process.env.HOSTINGER_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DETAIL_DELAY_MS;
}

export interface HostingerDomainListItem {
  id: number;
  domain: string | null;
  type: "domain" | "free_domain" | "domain_transfer" | "free_domain_transfer";
  status:
    | "active"
    | "pending_setup"
    | "expired"
    | "requested"
    | "pending_verification"
    | "deleted"
    | "suspended"
    | "failed";
  created_at: string;
  expires_at: string | null;
  verification: { type?: string } | null;
  folders: Array<{ id: number; name: string }>;
}

export interface HostingerDomainDetail {
  domain: string;
  status:
    | "active"
    | "requested"
    | "pending_delete"
    | "expired"
    | "suspended"
    | "failed"
    | "restoring"
    | "transferring"
    | "unknown";
  message: string | null;
  is_privacy_protection_allowed: boolean;
  is_privacy_protected: boolean;
  is_lockable: boolean;
  is_locked: boolean;
  name_servers: {
    ns1?: string;
    ns2?: string;
    ns3?: string;
    ns4?: string;
  };
  child_name_servers: unknown;
  domain_contacts: Record<string, number>;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
  registered_at: string | null;
  contact_verification: unknown;
  "60_days_lock_expires_at": string | null;
}

export class HostingerApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HostingerApiError";
  }
}

export function hostingerBaseUrl(): string {
  return (process.env.HOSTINGER_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function errorCode(status: number): string {
  if (status === 401 || status === 403) return "PROVIDER_AUTH";
  if (status === 404) return "DOMAIN_NOT_FOUND";
  if (status === 422) return "PROVIDER_REJECTED";
  if (status === 429) return "PROVIDER_RATE_LIMITED";
  if (status >= 500) return "PROVIDER_ERROR";
  return "PROVIDER_ERROR";
}

function detailFromBody(body: string): string {
  if (!body.trim()) return "";
  try {
    const parsed = JSON.parse(body) as { message?: unknown; error?: unknown };
    if (typeof parsed.message === "string") return parsed.message;
    if (typeof parsed.error === "string") return parsed.error;
  } catch {
    /* plain text body */
  }
  return body.slice(0, 300);
}

export function hostingerRequest<T>(
  credentials: Credentials,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const key = providerRateLimitIdentity("hostinger", credentials.apiKey.trim());
  return withProviderRateLimit(
    key,
    hostingerDelayMs(),
    () => performHostingerRequest<T>(credentials, path, init),
    init.signal ?? undefined,
  );
}

async function performHostingerRequest<T>(
  credentials: Credentials,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${credentials.apiKey}`);
  headers.set("Accept", "application/json");
  headers.set("User-Agent", "domain-dashboard/0.2.1");
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    response = await fetch(`${hostingerBaseUrl()}${path}`, {
      ...init,
      headers,
      signal,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "Hostinger API 请求超时。"
        : "无法连接 Hostinger API，请检查网络或代理。";
    throw new HostingerApiError(0, "PROVIDER_UNAVAILABLE", message);
  }

  const text = await response.text();
  if (!response.ok) {
    throw new HostingerApiError(
      response.status,
      errorCode(response.status),
      detailFromBody(text) || `Hostinger API 返回 ${response.status}。`,
    );
  }
  if (!text.trim()) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HostingerApiError(
      response.status,
      "PROVIDER_ERROR",
      "Hostinger API 返回了无法解析的响应。",
    );
  }
}
