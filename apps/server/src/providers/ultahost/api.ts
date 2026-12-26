import { ProxyAgent, fetch as undiciFetch } from "undici";
import type { Credentials } from "../../security/credentials.js";
import { providerRateLimitIdentity, withProviderRateLimit } from "../rate-limit.js";
import type { ProviderAccountProfile } from "../types.js";

const DEFAULT_BASE_URL = "https://bill.ultahost.com/client-api/v1";
const REQUEST_TIMEOUT_MS = 20_000;
const USER_AGENT = "domain-dashboard/0.2.1";
const DEFAULT_DETAIL_DELAY_MS = 1000;

/** Ultahost allows 60 calls/minute per API key; 1000ms start spacing stays within 60/min. */
export function ultahostDelayMs(): number {
  const value = Number(process.env.ULTAHOST_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DETAIL_DELAY_MS;
}

export interface UltahostListMeta {
  total_records?: number;
  limit?: number;
  current_offset?: number;
  has_more?: boolean;
  next_offset?: number | null;
  prev_offset?: number | null;
  total_pages?: number;
}

export interface UltahostDomainListItem {
  id?: number | string;
  domain?: string;
  firstpaymentamount?: string;
  recurringamount?: string;
  registrationperiod?: number | string;
  registrationdate?: string;
  nextduedate?: string;
  status?: string;
  registrar?: string;
  [key: string]: unknown;
}

export interface UltahostDomainDetail extends UltahostDomainListItem {
  userid?: number;
  orderid?: number;
  type?: string;
  expirydate?: string;
  subscriptionid?: string;
  promoid?: number;
  nextinvoicedate?: string;
  additionalnotes?: string;
  paymentmethod?: string;
  dnsmanagement?: number | boolean;
  emailforwarding?: number | boolean;
  idprotection?: number | boolean;
  is_premium?: number | boolean;
  donotrenew?: number | boolean;
  reminders?: string;
  synced?: number;
  created_at?: string;
  updated_at?: string;
}

export interface UltahostDomainsPage {
  meta: UltahostListMeta;
  data: UltahostDomainListItem[];
}

export interface UltahostNameserversData {
  domainid?: number | string;
  [key: string]: unknown;
}

export class UltahostApiError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus: number,
    message: string,
    readonly apiStatus: number | null = null,
  ) {
    super(message);
    this.name = "UltahostApiError";
  }
}

export function ultahostApiBaseUrl(): string {
  return (process.env.ULTAHOST_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export function resolveUltahostProxy(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw =
    env.ULTAHOST_PROXY?.trim() ||
    env.HTTPS_PROXY?.trim() ||
    env.https_proxy?.trim() ||
    env.HTTP_PROXY?.trim() ||
    env.http_proxy?.trim() ||
    "";
  return raw === "" ? null : raw;
}

const proxyAgents = new Map<string, ProxyAgent>();

function proxyAgentFor(proxyUrl: string): ProxyAgent {
  let parsed: URL;
  try {
    parsed = new URL(proxyUrl);
  } catch {
    throw new UltahostApiError(
      "PROVIDER_ERROR",
      0,
      "ULTAHOST_PROXY 配置无效：需要 http:// 或 https:// 代理 URL。",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UltahostApiError(
      "PROVIDER_ERROR",
      0,
      "ULTAHOST_PROXY 配置无效：仅支持 http:// 或 https:// 代理 URL。",
    );
  }
  let agent = proxyAgents.get(proxyUrl);
  if (!agent) {
    agent = new ProxyAgent(proxyUrl);
    proxyAgents.set(proxyUrl, agent);
  }
  return agent;
}

interface FetchResponseLike {
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeMessage(value: unknown, apiKey: string, maxLength = 200): string | null {
  if (typeof value !== "string") return null;
  let text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (apiKey) text = text.split(apiKey).join("[REDACTED]");
  return text.slice(0, maxLength);
}

function isCloudflareChallenge(
  status: number,
  headers: FetchResponseLike["headers"],
  bodyText: string,
): boolean {
  if (status !== 403 && status !== 503) return false;
  const mitigated = headers.get("cf-mitigated");
  if (mitigated && mitigated.toLowerCase().includes("challenge")) return true;
  const contentType = headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/html")) return false;
  return (
    /<title>\s*Just a moment\.\.\./i.test(bodyText) ||
    /challenges\.cloudflare\.com/i.test(bodyText) ||
    /cf-chl/i.test(bodyText)
  );
}

function errorFromResponse(
  status: number,
  body: Record<string, unknown>,
  apiKey: string,
  fallbackMessage?: string,
): UltahostApiError {
  const apiStatus = typeof body.status === "number" ? body.status : null;
  const detail = safeMessage(body.message, apiKey);
  const effectiveStatus = status >= 400 ? status : (apiStatus ?? status);

  if (effectiveStatus === 401 || effectiveStatus === 403) {
    return new UltahostApiError(
      "PROVIDER_AUTH",
      effectiveStatus,
      "Ultahost API Key 无效、只读或无权访问该资源。",
      apiStatus,
    );
  }
  if (effectiveStatus === 404) {
    return new UltahostApiError(
      "DOMAIN_NOT_FOUND",
      effectiveStatus,
      "域名不存在或不属于该 Ultahost 账号。",
      apiStatus,
    );
  }
  if (effectiveStatus === 429) {
    const retryAfter =
      typeof body.retry_after === "number" && Number.isFinite(body.retry_after)
        ? Math.max(0, Math.ceil(body.retry_after))
        : null;
    return new UltahostApiError(
      "PROVIDER_RATE_LIMITED",
      effectiveStatus,
      retryAfter !== null
        ? `Ultahost API 限流（每个 API Key 每分钟 60 次），请约 ${retryAfter} 秒后重试。`
        : "Ultahost API 限流（每个 API Key 每分钟 60 次），请稍后重试。",
      apiStatus,
    );
  }
  if (effectiveStatus >= 500) {
    return new UltahostApiError(
      "PROVIDER_ERROR",
      effectiveStatus,
      detail ?? `Ultahost API 返回 ${effectiveStatus}。`,
      apiStatus,
    );
  }
  if (effectiveStatus >= 400) {
    return new UltahostApiError(
      "PROVIDER_REJECTED",
      effectiveStatus,
      detail ?? fallbackMessage ?? `Ultahost API 拒绝了请求（HTTP ${effectiveStatus}）。`,
      apiStatus,
    );
  }
  return new UltahostApiError(
    "PROVIDER_ERROR",
    effectiveStatus,
    detail ?? fallbackMessage ?? "Ultahost API 返回了非成功业务状态。",
    apiStatus,
  );
}

interface UltahostRequestOptions {
  signal?: AbortSignal;
  body?: string;
  fallbackMessage?: string;
}

function ultahostRequest<T>(
  credentials: Credentials,
  method: "GET" | "POST",
  query: Record<string, string>,
  options: UltahostRequestOptions = {},
): Promise<T> {
  const apiKey = credentials.apiKey.trim();
  if (!apiKey) {
    return Promise.reject(new UltahostApiError("PROVIDER_AUTH", 401, "缺少 Ultahost API Key。"));
  }
  const key = providerRateLimitIdentity("ultahost", apiKey);
  return withProviderRateLimit(
    key,
    ultahostDelayMs(),
    () => performUltahostRequest<T>(credentials, method, query, options),
    options.signal,
  );
}

async function performUltahostRequest<T>(
  credentials: Credentials,
  method: "GET" | "POST",
  query: Record<string, string>,
  options: UltahostRequestOptions = {},
): Promise<T> {
  const apiKey = credentials.apiKey.trim();
  if (!apiKey) {
    throw new UltahostApiError("PROVIDER_AUTH", 401, "缺少 Ultahost API Key。");
  }

  const { fallbackMessage, signal: callerSignal, body: requestBody } = options;
  const params = new URLSearchParams(query);
  const url = `${ultahostApiBaseUrl()}?${params.toString()}`;
  const headers: Record<string, string> = {
    "x-api-key": apiKey,
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };
  if (requestBody) headers["Content-Type"] = "application/json";

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;

  let response: FetchResponseLike;
  try {
    const proxyUrl = resolveUltahostProxy();
    const requestInit = {
      method,
      headers,
      signal,
      ...(requestBody !== undefined ? { body: requestBody } : {}),
    };
    if (proxyUrl) {
      const dispatcher = proxyAgentFor(proxyUrl);
      response = (await undiciFetch(url, {
        ...requestInit,
        dispatcher,
      } as unknown as Parameters<typeof undiciFetch>[1])) as unknown as FetchResponseLike;
    } else {
      response = (await fetch(url, requestInit)) as unknown as FetchResponseLike;
    }
  } catch (error) {
    if (error instanceof UltahostApiError) throw error;
    if (callerSignal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "Ultahost API 请求超时。"
        : "无法连接 Ultahost API，请检查网络或 ULTAHOST_PROXY 代理配置。";
    throw new UltahostApiError("PROVIDER_UNAVAILABLE", 0, message);
  }

  let text: string;
  try {
    text = await response.text();
  } catch {
    throw new UltahostApiError(
      "PROVIDER_UNAVAILABLE",
      response.status,
      "读取 Ultahost API 响应失败。",
    );
  }

  if (isCloudflareChallenge(response.status, response.headers, text)) {
    throw new UltahostApiError(
      "PROVIDER_EGRESS_BLOCKED",
      response.status,
      "Ultahost API 被 Cloudflare 挑战拦截；请配置 ULTAHOST_PROXY 或改用可访问该 API 的网络后重试。",
    );
  }

  let parsed: unknown = null;
  try {
    parsed = text.trim() ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  const body = asObject(parsed);

  if (!response.ok) {
    throw errorFromResponse(response.status, body, apiKey, fallbackMessage);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const html = text.trimStart().startsWith("<");
    throw new UltahostApiError(
      "PROVIDER_ERROR",
      response.status,
      html
        ? "Ultahost API 返回了 HTML 响应，可能需要配置 ULTAHOST_PROXY。"
        : "Ultahost API 返回了无法解析的响应。",
    );
  }
  if (typeof body.status === "number" && body.status !== 200) {
    throw errorFromResponse(response.status, body, apiKey, fallbackMessage);
  }
  return parsed as T;
}

function asFiniteNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function requestOptions(init: RequestInit): UltahostRequestOptions {
  return { signal: init.signal ?? undefined };
}

export async function listUltahostDomains(
  credentials: Credentials,
  params: { limit: number; offset: number },
  init: RequestInit = {},
): Promise<UltahostDomainsPage> {
  const payload = await ultahostRequest<Record<string, unknown>>(
    credentials,
    "GET",
    {
      action: "get_domains",
      limit: String(params.limit),
      offset: String(params.offset),
    },
    requestOptions(init),
  );
  const rawMeta = asObject(payload.meta);
  const meta: UltahostListMeta = {
    total_records: asFiniteNumber(rawMeta.total_records) ?? undefined,
    limit: asFiniteNumber(rawMeta.limit) ?? undefined,
    current_offset: asFiniteNumber(rawMeta.current_offset) ?? undefined,
    has_more: typeof rawMeta.has_more === "boolean" ? rawMeta.has_more : undefined,
    next_offset: asFiniteNumber(rawMeta.next_offset),
    prev_offset: asFiniteNumber(rawMeta.prev_offset),
    total_pages: asFiniteNumber(rawMeta.total_pages) ?? undefined,
  };
  if (!Array.isArray(payload.data)) {
    throw new UltahostApiError("PROVIDER_ERROR", 200, "Ultahost API 响应缺少域名列表。");
  }
  const data = payload.data.filter(
    (item): item is UltahostDomainListItem => Boolean(item) && typeof item === "object",
  );
  return { meta, data };
}

export async function getUltahostDomain(
  credentials: Credentials,
  params: { domainId?: number; domain?: string },
  init: RequestInit = {},
): Promise<UltahostDomainDetail> {
  const query: Record<string, string> = { action: "get_domain" };
  if (params.domainId !== undefined) query.domainid = String(params.domainId);
  else if (params.domain) query.domain = params.domain;
  else throw new UltahostApiError("PROVIDER_REJECTED", 0, "缺少 Ultahost 域名 ID 或域名。");
  const payload = await ultahostRequest<Record<string, unknown>>(
    credentials,
    "GET",
    query,
    requestOptions(init),
  );
  const data = payload.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new UltahostApiError("PROVIDER_ERROR", 200, "Ultahost API 响应缺少域名详情。");
  }
  return data as UltahostDomainDetail;
}

export async function updateUltahostNameservers(
  credentials: Credentials,
  domainId: number,
  nameservers: string[],
  init: RequestInit = {},
): Promise<UltahostNameserversData> {
  if (nameservers.length < 2 || nameservers.length > 5) {
    throw new UltahostApiError("PROVIDER_REJECTED", 0, "Ultahost 需要 2–5 个名称服务器。");
  }
  const body: Record<string, unknown> = {
    action: "update_nameservers",
    domainid: domainId,
  };
  nameservers.forEach((host, index) => {
    body[`ns${index + 1}`] = host;
  });
  const payload = await ultahostRequest<Record<string, unknown>>(
    credentials,
    "POST",
    {},
    {
      ...requestOptions(init),
      body: JSON.stringify(body),
      fallbackMessage: "Ultahost 拒绝了名称服务器更新；请检查域名状态与名称服务器。",
    },
  );
  return asObject(payload.data);
}

function profileText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** 账号资料只读请求：仅提取邮箱与姓名/公司名，不返回 id、地址、电话或税号。 */
export async function getUltahostProfile(
  credentials: Credentials,
  init: RequestInit = {},
): Promise<ProviderAccountProfile> {
  const payload = await ultahostRequest<Record<string, unknown>>(
    credentials,
    "GET",
    { action: "get_profile" },
    requestOptions(init),
  );
  const data = payload.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new UltahostApiError("PROVIDER_ERROR", 200, "Ultahost API 响应缺少账号资料。");
  }
  const record = data as Record<string, unknown>;
  const first = profileText(record.firstname);
  const last = profileText(record.lastname);
  const combined = [first, last].filter((part): part is string => Boolean(part)).join(" ");
  return {
    email: profileText(record.email),
    name: combined || profileText(record.companyname),
  };
}
