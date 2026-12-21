import { createHash } from "node:crypto";
import type { Credentials } from "../../security/credentials.js";

const DEFAULT_BASE_URL = "https://api.openprovider.eu/v1";
const REQUEST_TIMEOUT_MS = 20_000;
const TOKEN_TTL_MS = 47 * 60 * 60 * 1000;

export interface OpenProviderEnvelope<T> {
  code: number;
  desc: string;
  data: T;
}

export interface OpenProviderNameServer {
  seq_nr?: number;
  name: string;
  ip?: string;
  ip6?: string;
}

export interface OpenProviderDnssecKey {
  protocol?: number;
  flags?: number;
  alg?: number;
  pub_key?: string;
  readonly?: number;
  [key: string]: unknown;
}

export interface OpenProviderDomainItem {
  id: number;
  reseller_id?: number;
  domain: { name: string; extension: string };
  status: string;
  type: string;
  autorenew: string;
  creation_date?: string | null;
  expiration_date: string | null;
  renewal_date: string | null;
  registry_expiration_date?: string | null;
  name_servers?: OpenProviderNameServer[];
  ns_group?: string;
  is_locked: boolean;
  is_lockable?: boolean;
  is_private_whois_enabled: boolean;
  is_private_whois_allowed?: boolean;
  is_client_hold_enabled?: boolean;
  restorable_until?: string | null;
  soft_quarantine_expiry_date?: string | null;
  hard_quarantine_expiry_date?: string | null;
  verification_email_status?: string | null;
  can_renew?: boolean;
  is_dnssec_enabled?: boolean | null;
  dnssec?: string | null;
  dnssec_keys?: OpenProviderDnssecKey[] | null;
  is_premium?: boolean;
  is_hosted_whois?: boolean;
  trade_allowed?: boolean;
  transfer_auth_code_required?: string;
  auth_code?: string;
  internal_auth_code?: string;
  trade_auth_code?: string;
  owner?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface OpenProviderDomainListData {
  results: OpenProviderDomainItem[];
  total: number;
}

export type OpenProviderDomainDetailData = OpenProviderDomainItem;

export interface OpenProviderUpdateDomainData {
  id?: number;
  status?: string;
}

export interface OpenProviderLoginData {
  token: string;
  reseller_id?: number;
  expires_at?: string;
}

export class OpenProviderApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "OpenProviderApiError";
  }
}

export function openProviderBaseUrl(credentials?: Credentials): string {
  const endpoint = credentials?.endpoint?.trim();
  if (endpoint) {
    return endpoint
      .replace(/\/+$/, "")
      .replace(/\/auth\/login$/, "")
      .replace(/\/+$/, "");
  }
  return (process.env.OPENPROVIDER_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export function isTokenCredential(credentials: Credentials): boolean {
  return credentials.apiSecret.trim() === "";
}

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

const tokenCache = new Map<string, TokenCacheEntry>();

function tokenCacheKey(accountId: string, credentials: Credentials): string {
  const usernameHash = createHash("sha256").update(credentials.apiKey).digest("hex").slice(0, 16);
  return `${accountId}:${usernameHash}`;
}

function parseEnvelope<T>(text: string): OpenProviderEnvelope<T> | null {
  if (!text.trim()) return null;
  try {
    const parsed = JSON.parse(text) as Partial<OpenProviderEnvelope<T>>;
    if (typeof parsed.code !== "number") return null;
    return {
      code: parsed.code,
      desc: typeof parsed.desc === "string" ? parsed.desc : "",
      data: parsed.data as T,
    };
  } catch {
    return null;
  }
}

function errorCode(status: number, envelope: OpenProviderEnvelope<unknown> | null): string {
  if (status === 401 || status === 403) return "PROVIDER_AUTH";
  if (envelope?.code === 10005) return "PROVIDER_AUTH";
  if (status === 404) return "DOMAIN_NOT_FOUND";
  if (status === 422) return "PROVIDER_REJECTED";
  if (status === 429) return "PROVIDER_RATE_LIMITED";
  if (status >= 500) return "PROVIDER_ERROR";
  if (/limit/i.test(envelope?.desc ?? "")) return "PROVIDER_RATE_LIMITED";
  return "PROVIDER_ERROR";
}

function apiError(
  status: number,
  envelope: OpenProviderEnvelope<unknown> | null,
): OpenProviderApiError {
  const desc = envelope?.desc?.trim();
  return new OpenProviderApiError(
    status,
    errorCode(status, envelope),
    desc || `OpenProvider API 返回 ${status}。`,
  );
}

async function login(credentials: Credentials, signal?: AbortSignal): Promise<TokenCacheEntry> {
  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    response = await fetch(`${openProviderBaseUrl(credentials)}/auth/login`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": "domain-dashboard/0.2.1",
      },
      body: JSON.stringify({ username: credentials.apiKey, password: credentials.apiSecret }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "OpenProvider 登录请求超时。"
        : "无法连接 OpenProvider API，请检查网络或代理。";
    throw new OpenProviderApiError(0, "PROVIDER_UNAVAILABLE", message);
  }

  const text = await response.text();
  const envelope = parseEnvelope<OpenProviderLoginData>(text);
  if (!response.ok || !envelope || envelope.code !== 0 || !envelope.data?.token) {
    throw apiError(response.status, envelope);
  }

  const expiresAt = envelope.data.expires_at ? Date.parse(envelope.data.expires_at) : Number.NaN;
  const ttl = Number.isNaN(expiresAt)
    ? TOKEN_TTL_MS
    : Math.max(60_000, Math.min(expiresAt - Date.now() - 5 * 60_000, TOKEN_TTL_MS));
  return { token: envelope.data.token, expiresAt: Date.now() + ttl };
}

async function authToken(
  accountId: string,
  credentials: Credentials,
  signal?: AbortSignal,
): Promise<string> {
  if (isTokenCredential(credentials)) return credentials.apiKey;
  const key = tokenCacheKey(accountId, credentials);
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  const fresh = await login(credentials, signal);
  tokenCache.set(key, fresh);
  return fresh.token;
}

export async function openProviderRequest<T>(
  credentials: Credentials,
  accountId: string,
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const token = await authToken(accountId, credentials, init.signal ?? undefined);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  headers.set("User-Agent", "domain-dashboard/0.2.1");
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    response = await fetch(`${openProviderBaseUrl(credentials)}${path}`, {
      ...init,
      headers,
      signal,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "OpenProvider API 请求超时。"
        : "无法连接 OpenProvider API，请检查网络或代理。";
    throw new OpenProviderApiError(0, "PROVIDER_UNAVAILABLE", message);
  }

  const text = await response.text();
  const envelope = parseEnvelope<T>(text);
  const authFailure =
    response.status === 401 || response.status === 403 || envelope?.code === 10005;
  if (authFailure && !isTokenCredential(credentials) && retry) {
    tokenCache.delete(tokenCacheKey(accountId, credentials));
    return openProviderRequest(credentials, accountId, path, init, false);
  }
  if (!response.ok || (envelope && envelope.code !== 0)) {
    throw apiError(response.status, envelope);
  }
  if (!envelope) {
    throw new OpenProviderApiError(
      response.status,
      "PROVIDER_ERROR",
      "OpenProvider API 返回了无法解析的响应。",
    );
  }
  return envelope.data;
}

export function clearOpenProviderTokenCache(): void {
  tokenCache.clear();
}
