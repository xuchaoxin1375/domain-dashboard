import {
  normalizeDomainName,
  type WhoisAttempt,
  type WhoisAttemptStage,
  type WhoisDsRecord,
  type WhoisHoldStatus,
  type WhoisLookupResult,
  type WhoisNameserverDetail,
  type WhoisRaw,
  type WhoisSource,
  type WhoisStatusDetail,
  type WhoisTerminalStatus,
} from "@domain-dashboard/shared";
import {
  type BootstrapData,
  type DomainRecord,
  type LookupAttempt,
  type LookupOptions,
  type LookupResult,
  normalizeEppStatus,
  lookup as rdapperLookup,
  toRegistrableDomain,
} from "rdapper";

const IANA_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";
const DEFAULT_BOOTSTRAP_TIMEOUT_MS = 5_000;
const DEFAULT_BOOTSTRAP_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BOOTSTRAP_NEGATIVE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;
const DEFAULT_CACHE_MAX_ENTRIES = 1_000;
const DEFAULT_LOOKUP_TIMEOUT_MS = 8_000;
const DEFAULT_LOOKUP_DEADLINE_MS = 20_000;
const DEFAULT_RAW_MAX_CHARS = 200_000;
const MAX_EMAIL_LENGTH = 320;

const ERROR_MESSAGES: Record<string, string> = {
  timeout: "查询超时，无法确认域名状态，请稍后重试。",
  rate_limited: "注册局限流，请稍后重试。",
  blocked: "注册局拒绝本机查询。",
  no_server: "该顶级域暂无可用 WHOIS 或 RDAP 服务。",
  invalid_tld: "该顶级域暂无可用 WHOIS 或 RDAP 服务。",
  rdap_unavailable: "该顶级域暂无可用 WHOIS 或 RDAP 服务。",
  no_data: "返回内容为空或无法识别，不能判定为未注册。",
  unparseable: "返回内容为空或无法识别，不能判定为未注册。",
  connect_failed: "网络或注册局服务异常，请稍后重试。",
  http_error: "网络或注册局服务异常，请稍后重试。",
  invalid_input: "域名格式无效或不是可注册域名。",
  aborted: "查询已中断，请稍后重试。",
  unsupported_runtime: "当前运行环境不支持 WHOIS 查询。",
  unknown: "查询失败，请稍后重试。",
};

export type WhoisLookupFunction = (domain: string, options: LookupOptions) => Promise<LookupResult>;
export type WhoisBootstrapFetcher = () => Promise<BootstrapData>;

export interface WhoisServiceOptions {
  lookupFn?: WhoisLookupFunction;
  fetchBootstrap?: WhoisBootstrapFetcher;
  now?: () => number;
  cacheTtlMs?: number;
  cacheMaxEntries?: number;
  bootstrapTtlMs?: number;
  bootstrapNegativeTtlMs?: number;
  lookupTimeoutMs?: number;
  lookupDeadlineMs?: number;
  rawMaxChars?: number;
}

export interface WhoisServiceLookupOptions {
  forceRefresh?: boolean;
  signal?: AbortSignal;
}

export interface NormalizedWhoisInput {
  valid: boolean;
  domain: string;
}

export function whoisErrorMessage(errorCode: string): string {
  return ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unknown ?? "查询失败，请稍后重试。";
}

/**
 * Normalize pasted or stored input to the registrable domain used by rdapper.
 * Blank input returns null so batch callers can skip empty lines without an
 * item; non-blank invalid input is preserved for an explicit invalid row.
 */
export function normalizeWhoisInput(raw: string): NormalizedWhoisInput | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = normalizeDomainName(trimmed);
  const candidate = cleaned ?? trimmed;
  let registrable: string | null = null;
  try {
    registrable = toRegistrableDomain(candidate);
  } catch {
    registrable = null;
  }
  if (!registrable) {
    return { valid: false, domain: candidate.slice(0, 300) || trimmed.slice(0, 300) || "-" };
  }
  return { valid: true, domain: registrable.toLowerCase() };
}

function baseResultFields() {
  return {
    source: null,
    tld: null,
    unicodeName: null,
    punycodeName: null,
    registry: null,
    reseller: null,
    registrar: null,
    registrarIanaId: null,
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [] as string[],
    statusDetails: [] as WhoisStatusDetail[],
    holdStatuses: [] as WhoisHoldStatus[],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [] as string[],
    nameserverDetails: [] as WhoisNameserverDetail[],
    dnssec: null,
    dsRecords: [] as WhoisDsRecord[],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [] as string[],
    attempts: [] as WhoisAttempt[],
    errorCode: null,
    errorMessage: null,
    warnings: [] as string[],
    fetchedAt: null,
    durationMs: 0,
    cached: false,
  };
}

export function invalidWhoisResult(domain: string, fetchedAt = new Date()): WhoisLookupResult {
  const value = domain.trim().slice(0, 300) || "-";
  return {
    ...baseResultFields(),
    domain: value,
    status: "invalid",
    errorCode: "INVALID_DOMAIN",
    errorMessage: "域名格式无效或不是可注册域名。",
    fetchedAt: fetchedAt.toISOString(),
    raw: null,
  };
}

export function failedWhoisResult(
  domain: string,
  errorCode: string,
  fetchedAt: string,
  durationMs: number,
  attempts: WhoisAttempt[] = [],
): WhoisLookupResult {
  return {
    ...baseResultFields(),
    domain,
    status: errorCode === "timeout" ? "timeout" : "failed",
    attempts,
    errorCode,
    errorMessage: whoisErrorMessage(errorCode),
    fetchedAt,
    durationMs,
    raw: null,
  };
}

function normalizeDateField(
  value: string | undefined,
  label: string,
  warnings: string[],
): string | null {
  if (!value?.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    warnings.push(`${label}无法解析，已忽略。`);
    return null;
  }
  return date.toISOString();
}

function normalizeOptionalText(value: string | undefined, maxLength = 300): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function normalizeStatusDetails(record: DomainRecord): WhoisStatusDetail[] {
  const seen = new Map<string, WhoisStatusDetail>();
  for (const entry of record.statuses ?? []) {
    const rawStatus = typeof entry.status === "string" ? entry.status.trim() : "";
    if (!rawStatus) continue;
    let status = rawStatus;
    try {
      status = normalizeEppStatus(rawStatus).trim() || rawStatus;
    } catch {
      status = rawStatus;
    }
    if (!status) continue;
    const description =
      typeof entry.description === "string" && entry.description.trim()
        ? entry.description.trim()
        : null;
    const raw = typeof entry.raw === "string" && entry.raw.trim() ? entry.raw.trim() : null;
    const existing = seen.get(status);
    if (existing) {
      if (!existing.description && description) existing.description = description;
      if (!existing.raw && raw) existing.raw = raw;
    } else {
      seen.set(status, { status, description, raw });
    }
  }
  return [...seen.values()];
}

function deriveHoldStatuses(statuses: string[]): WhoisHoldStatus[] {
  const lower = new Set(statuses.map((status) => status.toLowerCase()));
  const holds: WhoisHoldStatus[] = [];
  if (lower.has("clienthold")) holds.push("clientHold");
  if (lower.has("serverhold")) holds.push("serverHold");
  return holds;
}

function deriveTransferLock(record: DomainRecord, statuses: string[]): boolean | null {
  if (typeof record.transferLock === "boolean") return record.transferLock;
  if (statuses.length === 0) return null;
  const lower = new Set(statuses.map((status) => status.toLowerCase()));
  return lower.has("clienttransferprohibited") || lower.has("servertransferprohibited");
}

function firstEmail(value: string | string[] | undefined): string | null {
  const items = Array.isArray(value) ? value : value ? [value] : [];
  for (const item of items) {
    const email = typeof item === "string" ? item.trim() : "";
    if (email) return email.slice(0, MAX_EMAIL_LENGTH);
  }
  return null;
}

function pickAbuseEmail(record: DomainRecord): string | null {
  const contact = record.contacts?.find((item) => item.type === "abuse");
  return firstEmail(contact?.email) ?? firstEmail(record.registrar?.email);
}

function registrarAddress(registrar: DomainRecord["registrar"]): string | null {
  if (!registrar) return null;
  const street = (registrar.street ?? [])
    .map((line) => normalizeOptionalText(line, 200))
    .filter((line): line is string => Boolean(line))
    .join(", ");
  const cityLine = [registrar.city, registrar.state, registrar.postalCode]
    .map((part) => normalizeOptionalText(part, 120))
    .filter((part): part is string => Boolean(part))
    .join(" ");
  const parts = [street, cityLine, normalizeOptionalText(registrar.country, 120)].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(", ").slice(0, 500) : null;
}

function normalizeIpList(values: string[] | undefined): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values ?? []) {
    const value = typeof item === "string" ? item.trim() : "";
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function normalizeNameservers(record: DomainRecord): {
  nameservers: string[];
  nameserverDetails: WhoisNameserverDetail[];
} {
  const byHost = new Map<string, WhoisNameserverDetail>();
  for (const item of record.nameservers ?? []) {
    const host =
      typeof item.host === "string" ? item.host.trim().toLowerCase().replace(/\.$/, "") : "";
    if (!host) continue;
    const ipv4 = normalizeIpList(item.ipv4);
    const ipv6 = normalizeIpList(item.ipv6);
    const existing = byHost.get(host);
    if (existing) {
      existing.ipv4 = normalizeIpList([...existing.ipv4, ...ipv4]);
      existing.ipv6 = normalizeIpList([...existing.ipv6, ...ipv6]);
    } else {
      byHost.set(host, { host, ipv4, ipv6 });
    }
  }
  const nameserverDetails = [...byHost.values()];
  return {
    nameservers: nameserverDetails.map((item) => item.host),
    nameserverDetails,
  };
}

function normalizeDsRecords(record: DomainRecord): WhoisDsRecord[] {
  return (record.dnssec?.dsRecords ?? []).map((item) => ({
    keyTag:
      typeof item.keyTag === "number" && Number.isFinite(item.keyTag)
        ? Math.trunc(item.keyTag)
        : null,
    algorithm:
      typeof item.algorithm === "number" && Number.isFinite(item.algorithm)
        ? Math.trunc(item.algorithm)
        : null,
    digestType:
      typeof item.digestType === "number" && Number.isFinite(item.digestType)
        ? Math.trunc(item.digestType)
        : null,
    digest: typeof item.digest === "string" && item.digest.trim() ? item.digest.trim() : null,
  }));
}

function normalizeRdapServers(record: DomainRecord): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of record.rdapServers ?? []) {
    const server = typeof value === "string" ? value.trim() : "";
    if (!server || seen.has(server)) continue;
    seen.add(server);
    result.push(server);
  }
  return result;
}

function mapAttempts(attempts: LookupAttempt[] | undefined): WhoisAttempt[] {
  return (attempts ?? []).map((attempt) => {
    const stage: WhoisAttemptStage | null =
      attempt.stage === "connect" || attempt.stage === "read" ? attempt.stage : null;
    return {
      phase: attempt.phase,
      server: typeof attempt.server === "string" ? attempt.server : "",
      ok: attempt.ok === true,
      durationMs: Math.max(
        0,
        Math.round(Number.isFinite(attempt.durationMs) ? attempt.durationMs : 0),
      ),
      errorCode: attempt.errorCode ?? null,
      error: attempt.error ?? null,
      stage,
      partial: attempt.partial === true,
    };
  });
}

function formatRawResponse(
  record: DomainRecord,
  maxChars: number,
  warnings: string[],
): WhoisRaw | null {
  let format: WhoisRaw["format"];
  let text: string;
  try {
    if (record.rawRdap !== undefined) {
      format = "rdap_json";
      text = JSON.stringify(record.rawRdap, null, 2);
    } else if (typeof record.rawWhois === "string" && record.rawWhois.length > 0) {
      format = "whois_text";
      text = record.rawWhois;
    } else {
      return null;
    }
  } catch {
    warnings.push("原始响应无法序列化，已忽略。");
    return null;
  }
  if (text.length > maxChars) {
    text = text.slice(0, maxChars);
    warnings.push(`原始响应超过 ${maxChars} 个字符，已截断。`);
  }
  return { format, text };
}

function mapSuccessfulRecord(
  domain: string,
  record: DomainRecord,
  attempts: WhoisAttempt[],
  fetchedAt: string,
  durationMs: number,
  rawMaxChars: number,
): WhoisLookupResult {
  const warnings: string[] = [];
  for (const warning of record.warnings ?? []) {
    const value = typeof warning === "string" ? warning.trim() : "";
    if (value && !warnings.includes(value)) warnings.push(value);
  }
  const statusDetails = normalizeStatusDetails(record);
  const statuses = statusDetails.map((item) => item.status);
  const holdStatuses = deriveHoldStatuses(statuses);
  const createdAt = normalizeDateField(record.creationDate, "注册时间", warnings);
  const updatedAt = normalizeDateField(record.updatedDate, "更新时间", warnings);
  const expiresAt = normalizeDateField(record.expirationDate, "到期时间", warnings);
  const deletionDate = normalizeDateField(record.deletionDate, "删除时间", warnings);
  const source: WhoisSource | null =
    record.source === "rdap" || record.source === "whois" ? record.source : null;
  const status: WhoisTerminalStatus = record.isRegistered ? "registered" : "not_registered";
  const raw = formatRawResponse(record, rawMaxChars, warnings);
  const registrar = record.registrar;
  const nameserverInfo = normalizeNameservers(record);
  return {
    domain,
    status,
    source,
    tld: normalizeOptionalText(record.tld, 100),
    unicodeName: normalizeOptionalText(record.unicodeName, 300),
    punycodeName: normalizeOptionalText(record.punycodeName, 300),
    registry: normalizeOptionalText(record.registry, 200),
    reseller: normalizeOptionalText(record.reseller, 200),
    registrar: normalizeOptionalText(registrar?.name, 200),
    registrarIanaId: normalizeOptionalText(registrar?.ianaId, 40),
    registrarUrl: normalizeOptionalText(registrar?.url, 500),
    registrarEmail: normalizeOptionalText(registrar?.email, MAX_EMAIL_LENGTH),
    registrarPhone: normalizeOptionalText(registrar?.phone, 120),
    registrarAddress: registrarAddress(registrar),
    statuses,
    statusDetails,
    holdStatuses,
    createdAt,
    updatedAt,
    expiresAt,
    deletionDate,
    transferLock: deriveTransferLock(record, statuses),
    nameservers: nameserverInfo.nameservers,
    nameserverDetails: nameserverInfo.nameserverDetails,
    dnssec: typeof record.dnssec?.enabled === "boolean" ? record.dnssec.enabled : null,
    dsRecords: normalizeDsRecords(record),
    privacyEnabled: typeof record.privacyEnabled === "boolean" ? record.privacyEnabled : null,
    abuseEmail: pickAbuseEmail(record),
    whoisServer: normalizeOptionalText(record.whoisServer, 300),
    rdapServers: normalizeRdapServers(record),
    attempts,
    errorCode: null,
    errorMessage: null,
    warnings,
    fetchedAt,
    durationMs,
    cached: false,
    raw,
  };
}

function mapLookupResult(
  domain: string,
  result: LookupResult,
  meta: { fetchedAt: string; durationMs: number; rawMaxChars: number },
): WhoisLookupResult {
  const attempts = mapAttempts(result.attempts);
  if (!result.ok) {
    return failedWhoisResult(
      domain,
      result.errorCode ?? "unknown",
      meta.fetchedAt,
      meta.durationMs,
      attempts,
    );
  }
  if (!result.record) {
    return failedWhoisResult(domain, "unparseable", meta.fetchedAt, meta.durationMs, attempts);
  }
  return mapSuccessfulRecord(
    domain,
    result.record,
    attempts,
    meta.fetchedAt,
    meta.durationMs,
    meta.rawMaxChars,
  );
}

export async function defaultFetchBootstrap(): Promise<BootstrapData> {
  const response = await fetch(IANA_BOOTSTRAP_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(DEFAULT_BOOTSTRAP_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`IANA bootstrap request failed: HTTP ${response.status}`);
  const payload = (await response.json()) as Partial<BootstrapData> | null;
  if (!payload || !Array.isArray(payload.services)) {
    throw new Error("Invalid IANA RDAP bootstrap data.");
  }
  return {
    version: typeof payload.version === "string" ? payload.version : "1.0",
    publication: typeof payload.publication === "string" ? payload.publication : "",
    ...(typeof payload.description === "string" ? { description: payload.description } : {}),
    services: payload.services,
  };
}

interface CacheEntry {
  result: WhoisLookupResult;
  expiresAt: number;
}

interface BootstrapEntry {
  data: BootstrapData;
  expiresAt: number;
}

export class WhoisService {
  private readonly lookupFn: WhoisLookupFunction;
  private readonly fetchBootstrap: WhoisBootstrapFetcher;
  private readonly now: () => number;
  private readonly cacheTtlMs: number;
  private readonly cacheMaxEntries: number;
  private readonly bootstrapTtlMs: number;
  private readonly bootstrapNegativeTtlMs: number;
  private readonly lookupTimeoutMs: number;
  private readonly lookupDeadlineMs: number;
  private readonly rawMaxChars: number;

  private readonly resultCache = new Map<string, CacheEntry>();
  private bootstrapCache: BootstrapEntry | null = null;
  private bootstrapNegativeUntil = 0;
  private bootstrapInFlight: Promise<BootstrapData | null> | null = null;

  constructor(options: WhoisServiceOptions = {}) {
    this.lookupFn = options.lookupFn ?? rdapperLookup;
    this.fetchBootstrap = options.fetchBootstrap ?? defaultFetchBootstrap;
    this.now = options.now ?? Date.now;
    this.cacheTtlMs = Math.max(0, options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS);
    this.cacheMaxEntries = Math.max(1, options.cacheMaxEntries ?? DEFAULT_CACHE_MAX_ENTRIES);
    this.bootstrapTtlMs = Math.max(0, options.bootstrapTtlMs ?? DEFAULT_BOOTSTRAP_TTL_MS);
    this.bootstrapNegativeTtlMs = Math.max(
      0,
      options.bootstrapNegativeTtlMs ?? DEFAULT_BOOTSTRAP_NEGATIVE_TTL_MS,
    );
    this.lookupTimeoutMs = Math.max(1, options.lookupTimeoutMs ?? DEFAULT_LOOKUP_TIMEOUT_MS);
    this.lookupDeadlineMs = Math.max(1, options.lookupDeadlineMs ?? DEFAULT_LOOKUP_DEADLINE_MS);
    this.rawMaxChars = Math.max(1, options.rawMaxChars ?? DEFAULT_RAW_MAX_CHARS);
  }

  async lookup(
    rawDomain: string,
    options: WhoisServiceLookupOptions = {},
  ): Promise<WhoisLookupResult> {
    const normalized = normalizeWhoisInput(rawDomain);
    if (!normalized?.valid) {
      return invalidWhoisResult(
        normalized?.domain ?? rawDomain.trim().slice(0, 300),
        new Date(this.now()),
      );
    }

    const domain = normalized.domain;
    if (!options.forceRefresh) {
      const cached = this.readCache(domain);
      if (cached) return cached;
    }

    const startedAt = this.now();
    const fetchedAt = new Date(startedAt).toISOString();
    try {
      const bootstrap = await this.resolveBootstrap();
      const lookupOptions: LookupOptions = {
        rdapFollowLinks: false,
        followWhoisReferral: true,
        maxWhoisReferralHops: 2,
        includeRaw: true,
        timeoutMs: this.lookupTimeoutMs,
        deadlineMs: this.lookupDeadlineMs,
        ...(bootstrap ? { customBootstrapData: bootstrap } : { whoisOnly: true }),
        ...(options.signal ? { signal: options.signal } : {}),
      };
      const result = await this.lookupFn(domain, lookupOptions);
      const durationMs = Math.max(0, Math.round(this.now() - startedAt));
      const mapped = mapLookupResult(domain, result, {
        fetchedAt,
        durationMs,
        rawMaxChars: this.rawMaxChars,
      });
      if (mapped.status === "registered" || mapped.status === "not_registered") {
        this.writeCache(domain, mapped);
      }
      return mapped;
    } catch {
      const durationMs = Math.max(0, Math.round(this.now() - startedAt));
      return failedWhoisResult(domain, "INTERNAL_LOOKUP_ERROR", fetchedAt, durationMs);
    }
  }

  private async resolveBootstrap(): Promise<BootstrapData | null> {
    const now = this.now();
    if (this.bootstrapCache && now < this.bootstrapCache.expiresAt) {
      return this.bootstrapCache.data;
    }
    if (this.bootstrapInFlight) return this.bootstrapInFlight;
    if (now < this.bootstrapNegativeUntil) {
      return this.bootstrapCache?.data ?? null;
    }
    const task = Promise.resolve().then(async (): Promise<BootstrapData | null> => {
      try {
        const data = await this.fetchBootstrap();
        if (!data || !Array.isArray(data.services) || data.services.length === 0) {
          throw new Error("Invalid IANA RDAP bootstrap data.");
        }
        this.bootstrapCache = { data, expiresAt: this.now() + this.bootstrapTtlMs };
        this.bootstrapNegativeUntil = 0;
        return data;
      } catch {
        this.bootstrapNegativeUntil = this.now() + this.bootstrapNegativeTtlMs;
        return this.bootstrapCache?.data ?? null;
      } finally {
        this.bootstrapInFlight = null;
      }
    });
    this.bootstrapInFlight = task;
    return task;
  }

  private readCache(domain: string): WhoisLookupResult | null {
    const entry = this.resultCache.get(domain);
    if (!entry) return null;
    if (this.now() >= entry.expiresAt) {
      this.resultCache.delete(domain);
      return null;
    }
    this.resultCache.delete(domain);
    this.resultCache.set(domain, entry);
    const copy = structuredClone(entry.result);
    copy.cached = true;
    return copy;
  }

  private writeCache(domain: string, result: WhoisLookupResult): void {
    if (this.cacheTtlMs <= 0) return;
    const now = this.now();
    for (const [key, entry] of this.resultCache) {
      if (now >= entry.expiresAt) this.resultCache.delete(key);
    }
    if (this.resultCache.has(domain)) this.resultCache.delete(domain);
    while (this.resultCache.size >= this.cacheMaxEntries) {
      const oldest = this.resultCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.resultCache.delete(oldest);
    }
    const stored = structuredClone(result);
    stored.cached = false;
    this.resultCache.set(domain, {
      result: stored,
      expiresAt: now + this.cacheTtlMs,
    });
  }
}
