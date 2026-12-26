import { createHmac, randomUUID } from "node:crypto";
import type { Credentials } from "../../security/credentials.js";
import { providerRateLimitIdentity, withProviderRateLimit } from "../rate-limit.js";

const DEFAULT_BASE_URL = "https://api.dynadot.com/restful/v2";
const REQUEST_TIMEOUT_MS = 20_000;
const USER_AGENT = "domain-dashboard/0.2.1";
const MAX_ERROR_MESSAGE_LENGTH = 200;
const DEFAULT_DETAIL_DELAY_MS = 1000;

export function dynadotDelayMs(): number {
  const value = Number(process.env.DYNADOT_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DETAIL_DELAY_MS;
}

export interface DynadotPagination {
  page: number | null;
  pageSize: number | null;
  total: number | null;
  hasNextPage: boolean | null;
}

export interface DynadotDomainRecord {
  domain_name?: unknown;
  expiration_date?: unknown;
  registration_date?: unknown;
  glue_info?: unknown;
  locked?: unknown;
  disabled?: unknown;
  hold?: unknown;
  privacy?: unknown;
  renew_option?: unknown;
  status?: unknown;
  transfer_lock_end_date?: unknown;
  [key: string]: unknown;
}

export interface DynadotAccountInfo {
  username: string | null;
  email: string | null;
  name: string | null;
}

export interface DynadotDomainListPage {
  items: DynadotDomainRecord[];
  pagination: DynadotPagination | null;
}

export class DynadotApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus = 0,
    readonly apiCode: number | null = null,
  ) {
    super(message);
    this.name = "DynadotApiError";
  }
}

export function dynadotBaseUrl(): string {
  return (process.env.DYNADOT_API_BASE?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export function dynadotSignature(input: {
  apiKey: string;
  apiSecret: string;
  pathAndQuery: string;
  requestId: string;
  body: string;
}): string {
  const stringToSign = `${input.apiKey}\n${input.pathAndQuery}\n${input.requestId}\n${input.body}`;
  return createHmac("sha256", input.apiSecret).update(stringToSign, "utf8").digest("base64");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function field(record: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) {
    if (name in record) return record[name];
  }
  return undefined;
}

function trimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function booleanValue(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["yes", "true", "1", "on"].includes(normalized)) return true;
    if (["no", "false", "0", "off"].includes(normalized)) return false;
  }
  return null;
}

function sanitizeMessage(value: string): string {
  const compact = value.replace(/\s+/g, " ").trim();
  return compact.length > MAX_ERROR_MESSAGE_LENGTH
    ? `${compact.slice(0, MAX_ERROR_MESSAGE_LENGTH)}…`
    : compact;
}

function envelopeMessage(parsed: Record<string, unknown> | null, fallback: string): string {
  if (!parsed) return fallback;
  const error = asRecord(parsed.error);
  const description =
    trimmedString(error?.description) ??
    trimmedString(error?.message) ??
    trimmedString(parsed.message) ??
    trimmedString(parsed.Message);
  return description ? sanitizeMessage(description) : fallback;
}

function isCloudflareChallenge(response: Response, text: string): boolean {
  const mitigated = response.headers.get("cf-mitigated")?.toLowerCase() ?? "";
  if (mitigated.includes("challenge")) return true;
  if (!text.trimStart().startsWith("<")) return false;
  const head = text.slice(0, 20_000).toLowerCase();
  return (
    head.includes("just a moment") ||
    head.includes("请稍候") ||
    head.includes("challenges.cloudflare.com") ||
    head.includes("cf-chl") ||
    head.includes("cf-mitigated")
  );
}

function statusError(
  status: number,
  parsed: Record<string, unknown> | null,
  fallback: string,
): DynadotApiError {
  const apiCodeRaw = parsed ? finiteNumber(field(parsed, "code")) : null;
  const apiCode = apiCodeRaw !== null && Number.isInteger(apiCodeRaw) ? apiCodeRaw : null;
  const detail = envelopeMessage(parsed, fallback);
  const effective = apiCode ?? status;
  if (effective === 401 || effective === 403) {
    return new DynadotApiError(
      "PROVIDER_AUTH",
      "Dynadot API Key 或签名无效，请检查凭据。",
      status,
      apiCode,
    );
  }
  if (effective === 429) {
    return new DynadotApiError(
      "PROVIDER_RATE_LIMITED",
      "Dynadot API 限流，请稍后重试。",
      status,
      apiCode,
    );
  }
  if (effective === 404) {
    return new DynadotApiError("DOMAIN_NOT_FOUND", detail, status, apiCode);
  }
  if (effective >= 500) {
    return new DynadotApiError("PROVIDER_ERROR", detail, status, apiCode);
  }
  return new DynadotApiError("PROVIDER_REJECTED", detail, status, apiCode);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  if (!text.trim()) return null;
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return null;
  }
}

export interface DynadotRequestOptions {
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * 发送 Dynadot RESTful v2 请求：Authorization Bearer + X-Signature HMAC-SHA256。
 * 不在错误消息、日志或异常中输出凭据、签名或完整 URL。
 */
export function dynadotRequest<T>(
  credentials: Credentials,
  method: "GET" | "PUT" | "POST" | "DELETE",
  path: string,
  options: DynadotRequestOptions = {},
): Promise<T | undefined> {
  const apiKey = credentials.apiKey.trim();
  if (!apiKey || !credentials.apiSecret.trim()) {
    return Promise.reject(
      new DynadotApiError("PROVIDER_AUTH", "缺少 Dynadot API Key 或 API Secret。", 401),
    );
  }
  const key = providerRateLimitIdentity("dynadot", apiKey);
  return withProviderRateLimit(
    key,
    dynadotDelayMs(),
    () => performDynadotRequest<T>(credentials, method, path, options),
    options.signal,
  );
}

async function performDynadotRequest<T>(
  credentials: Credentials,
  method: "GET" | "PUT" | "POST" | "DELETE",
  path: string,
  options: DynadotRequestOptions = {},
): Promise<T | undefined> {
  const url = new URL(`${dynadotBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(name, String(value));
  }

  const requestId = randomUUID();
  const bodyText = options.body === undefined ? "" : JSON.stringify(options.body);
  const pathAndQuery = `${url.pathname}${url.search}`;
  const signature = dynadotSignature({
    apiKey: credentials.apiKey,
    apiSecret: credentials.apiSecret,
    pathAndQuery,
    requestId,
    body: bodyText,
  });
  const headers = new Headers({
    Authorization: `Bearer ${credentials.apiKey}`,
    "X-Request-ID": requestId,
    "X-Signature": signature,
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": USER_AGENT,
  });

  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: bodyText === "" ? undefined : bodyText,
      redirect: "manual",
      signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const isTimeout =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new DynadotApiError(
      "PROVIDER_UNAVAILABLE",
      isTimeout ? "Dynadot API 请求超时。" : "无法连接 Dynadot API，请检查网络。",
    );
  }

  const text = await response.text();
  if (isCloudflareChallenge(response, text)) {
    throw new DynadotApiError(
      "PROVIDER_EGRESS_BLOCKED",
      "Dynadot API 返回 Cloudflare 挑战页，请检查网络或代理后重试。",
      response.status,
    );
  }

  if (response.status === 429) {
    throw new DynadotApiError(
      "PROVIDER_RATE_LIMITED",
      "Dynadot API 限流，请稍后重试。",
      response.status,
    );
  }
  if (response.status >= 500) {
    const parsed = parseJsonObject(text);
    throw new DynadotApiError(
      "PROVIDER_ERROR",
      envelopeMessage(parsed, `Dynadot API 返回 ${response.status}。`),
      response.status,
    );
  }
  if (response.status >= 300 && response.status < 400) {
    throw new DynadotApiError("PROVIDER_ERROR", "Dynadot API 返回了重定向响应。", response.status);
  }
  if (response.status === 401 || response.status === 403) {
    throw statusError(response.status, parseJsonObject(text), "Dynadot API 认证失败。");
  }

  const parsed = parseJsonObject(text);
  if (!response.ok) {
    throw statusError(response.status, parsed, `Dynadot API 返回 ${response.status}。`);
  }
  if (!parsed) {
    throw new DynadotApiError(
      "PROVIDER_ERROR",
      "Dynadot API 返回了无法解析的响应。",
      response.status,
    );
  }

  const apiCodeRaw = field(parsed, "code");
  const apiCode = apiCodeRaw === undefined || apiCodeRaw === null ? null : finiteNumber(apiCodeRaw);
  if (apiCode !== null && apiCode >= 400) {
    throw statusError(apiCode, parsed, `Dynadot API 业务码 ${apiCode}。`);
  }
  const data = parsed.data;
  return data === undefined || data === null ? undefined : (data as T);
}

export async function getDynadotAccountInfo(
  credentials: Credentials,
  options: { signal?: AbortSignal } = {},
): Promise<DynadotAccountInfo> {
  const data = await dynadotRequest<Record<string, unknown>>(credentials, "GET", "/accounts/info", {
    signal: options.signal,
  });
  const accountInfo = asRecord(field(asRecord(data) ?? {}, "account_info", "accountInfo"));
  if (!accountInfo) {
    throw new DynadotApiError("PROVIDER_ERROR", "Dynadot API 返回了无法解析的账号信息。");
  }
  const contact = asRecord(field(accountInfo, "account_contact", "accountContact"));
  return {
    username: trimmedString(field(accountInfo, "username")),
    email: trimmedString(field(contact ?? {}, "email")),
    name: trimmedString(field(contact ?? {}, "name")),
  };
}

export async function listDynadotDomainsPage(
  credentials: Credentials,
  params: { page: number; pageSize: number },
  options: { signal?: AbortSignal } = {},
): Promise<DynadotDomainListPage> {
  const data = await dynadotRequest<Record<string, unknown>>(credentials, "GET", "/domains", {
    query: {
      page: params.page,
      page_size: params.pageSize,
      status: "all",
    },
    signal: options.signal,
  });
  const dataRecord = asRecord(data) ?? {};
  const rawItems = field(dataRecord, "domain_info_list", "domainInfoList", "domainInfo", "domains");
  let items: DynadotDomainRecord[];
  if (rawItems === undefined || rawItems === null) {
    items = [];
  } else if (Array.isArray(rawItems)) {
    items = rawItems.filter(
      (item): item is DynadotDomainRecord =>
        item !== null && typeof item === "object" && !Array.isArray(item),
    );
  } else {
    throw new DynadotApiError("PROVIDER_ERROR", "Dynadot API 返回了无法解析的域名列表。");
  }

  const rawPagination = asRecord(field(dataRecord, "pagination_result", "paginationResult"));
  const pagination: DynadotPagination | null = rawPagination
    ? {
        page: finiteNumber(field(rawPagination, "page")),
        pageSize: finiteNumber(field(rawPagination, "page_size", "pageSize")),
        total: finiteNumber(field(rawPagination, "total")),
        hasNextPage: booleanValue(field(rawPagination, "has_next_page", "hasNextPage")),
      }
    : null;

  return { items, pagination };
}

export async function getDynadotDomain(
  credentials: Credentials,
  name: string,
  options: { signal?: AbortSignal } = {},
): Promise<DynadotDomainRecord> {
  const encoded = encodeURIComponent(name);
  const data = await dynadotRequest<Record<string, unknown>>(
    credentials,
    "GET",
    `/domains/${encoded}`,
    { signal: options.signal },
  );
  const dataRecord = asRecord(data);
  const domain = asRecord(field(dataRecord ?? {}, "domain_info", "domainInfo"));
  if (!domain) {
    throw new DynadotApiError("PROVIDER_ERROR", "Dynadot API 返回了无法解析的域名详情。");
  }
  return domain as DynadotDomainRecord;
}

export async function updateDynadotNameservers(
  credentials: Credentials,
  name: string,
  nameservers: string[],
  options: { signal?: AbortSignal } = {},
): Promise<void> {
  const encoded = encodeURIComponent(name);
  await dynadotRequest(credentials, "PUT", `/domains/${encoded}/nameservers`, {
    body: { nameserver_list: nameservers },
    signal: options.signal,
  });
}
