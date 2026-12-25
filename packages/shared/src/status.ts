export const PROVIDERS = [
  "spaceship",
  "hostinger",
  "openprovider",
  "namesilo",
  "wix",
  "ultahost",
  "dynadot",
  "westcn",
  "truehost",
] as const;

export type ProviderId = (typeof PROVIDERS)[number];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  spaceship: "Spaceship",
  hostinger: "Hostinger",
  openprovider: "OpenProvider",
  namesilo: "NameSilo",
  wix: "Wix",
  ultahost: "Ultahost",
  dynadot: "Dynadot",
  westcn: "西部数码",
  truehost: "Truehost",
};

export const PROVIDER_SHORT: Record<ProviderId, string> = {
  spaceship: "S",
  hostinger: "H",
  openprovider: "O",
  namesilo: "N",
  wix: "W",
  ultahost: "U",
  dynadot: "D",
  westcn: "西",
  truehost: "T",
};

export const PROVIDER_AVAILABILITY: Record<
  ProviderId,
  { available: boolean; reason: string | null }
> = {
  spaceship: { available: true, reason: null },
  hostinger: { available: true, reason: null },
  openprovider: { available: true, reason: null },
  namesilo: { available: true, reason: null },
  wix: { available: true, reason: null },
  ultahost: { available: true, reason: null },
  dynadot: { available: true, reason: null },
  westcn: {
    available: false,
    reason: "需要正式代理资格；本轮未接入。",
  },
  truehost: {
    available: false,
    reason: "需要 Reseller / WHMCS 资格；本轮未接入。",
  },
};

export const PROVIDER_INTEGRATIONS: Record<ProviderId, "live" | "mock" | "unavailable"> = {
  spaceship: "live",
  hostinger: "live",
  openprovider: "live",
  namesilo: "live",
  wix: "live",
  ultahost: "live",
  dynadot: "live",
  westcn: "unavailable",
  truehost: "unavailable",
};

export type ProviderCredentialKind =
  "key-secret" | "token" | "account-id-token" | "username-password-or-token";

export const PROVIDER_CREDENTIAL_KIND: Record<ProviderId, ProviderCredentialKind> = {
  spaceship: "key-secret",
  hostinger: "token",
  // OpenProvider 用用户名/密码换 48 小时 token；也允许直接填 token（apiSecret 为空）。
  openprovider: "username-password-or-token",
  // NameSilo 使用单个 API Key（查询参数 key），apiSecret 为空。
  namesilo: "token",
  // Wix 使用 Account ID + API Key，并依赖外部提供的域名清单。
  wix: "account-id-token",
  // Ultahost 使用单个 API Key（x-api-key），apiSecret 为空。
  ultahost: "token",
  // Dynadot RESTful v2 使用 API Key + API Secret；Secret 只用于 X-Signature HMAC-SHA256。
  dynadot: "key-secret",
  westcn: "key-secret",
  truehost: "key-secret",
};

export const PROVIDER_AUTO_RENEW_KNOWN: Record<ProviderId, boolean> = {
  spaceship: true,
  hostinger: false,
  openprovider: true,
  namesilo: true,
  // Wix Premium Assets 的 renewalType 可判断自动续费；个别未知资产由 flags.autoRenewKnown=false 覆盖。
  wix: true,
  ultahost: true,
  dynadot: true,
  westcn: false,
  truehost: false,
};

/**
 * 判断域名的自动续费状态是否已知。注册商级默认值由 PROVIDER_AUTO_RENEW_KNOWN 提供；
 * 适配器返回 flags.autoRenewKnown 时按域名覆盖，避免把单个未知资产显示为关闭或开启。
 */
export function isAutoRenewKnown(
  provider: ProviderId,
  flags?: Record<string, unknown> | null,
): boolean {
  const override = flags?.autoRenewKnown;
  return typeof override === "boolean" ? override : PROVIDER_AUTO_RENEW_KNOWN[provider];
}

export const PROVIDER_LOCK_KNOWN: Record<ProviderId, boolean> = {
  spaceship: true,
  hostinger: true,
  openprovider: true,
  namesilo: true,
  wix: false,
  ultahost: false,
  dynadot: true,
  westcn: false,
  truehost: false,
};

/**
 * 判断域名是否可读取注册商 API 的当前名称服务器。适配器通过 flags.nameserversKnown=false
 * 标记只读受限（Wix、Ultahost 等），其余按已知处理。
 */
export function isNameserversKnown(flags?: Record<string, unknown> | null): boolean {
  return flags?.nameserversKnown !== false;
}

export const PROVIDER_NAMESERVER_LIMITS: Record<ProviderId, { min: number; max: number }> = {
  spaceship: { min: 2, max: 6 },
  hostinger: { min: 2, max: 6 },
  openprovider: { min: 2, max: 6 },
  namesilo: { min: 2, max: 6 },
  // Wix Update Registered Domain 只接受恰好 2 个不同名称服务器。
  wix: { min: 2, max: 2 },
  // Ultahost update_nameservers 接受 ns1/ns2 必填、ns3..ns5 可选。
  ultahost: { min: 2, max: 5 },
  // Dynadot API 文档未给出 nameserver_list 最大长度（第三方记录为 13）；
  // 沿用应用层 2–6 个限制，不在本轮扩大全局上限。
  dynadot: { min: 2, max: 6 },
  westcn: { min: 2, max: 6 },
  truehost: { min: 2, max: 6 },
};

export const NORMALIZED_STATUSES = [
  "active",
  "expiring",
  "expired",
  "grace",
  "redemption",
  "pending_delete",
  "suspended",
  "pending_verification",
  "transferring",
  "unknown",
] as const;

export type NormalizedStatus = (typeof NORMALIZED_STATUSES)[number];

export const STATUS_LABELS: Record<NormalizedStatus, string> = {
  active: "正常",
  expiring: "即将到期",
  expired: "已过期",
  grace: "宽限期",
  redemption: "赎回期",
  pending_delete: "待删除",
  suspended: "被停止解析",
  pending_verification: "待验证",
  transferring: "转移中",
  unknown: "未知",
};

export const STATUS_ORDER: Record<NormalizedStatus, number> = {
  active: 0,
  expiring: 1,
  grace: 2,
  redemption: 3,
  expired: 4,
  suspended: 5,
  pending_verification: 6,
  transferring: 7,
  pending_delete: 8,
  unknown: 9,
};

export const DOMAIN_BUCKETS = ["active", "account_blocked", "stopped"] as const;
export type DomainBucket = (typeof DOMAIN_BUCKETS)[number];

export const DOMAIN_BUCKET_FILTERS = [...DOMAIN_BUCKETS, "all"] as const;
export type DomainBucketFilter = (typeof DOMAIN_BUCKET_FILTERS)[number];

export const DOMAIN_BUCKET_LABELS: Record<DomainBucketFilter, string> = {
  active: "活跃账号",
  account_blocked: "账号认证失败",
  stopped: "被停止解析",
  all: "全部域名",
};

export const DATA_STALE_STATUS = "data_stale" as const;
export type DomainDisplayStatus = NormalizedStatus | typeof DATA_STALE_STATUS;

export const DOMAIN_DISPLAY_STATUS_LABELS: Record<DomainDisplayStatus, string> = {
  ...STATUS_LABELS,
  // 账号认证失败且数据停留在上次同步的 active 状态；不是标准状态，也不属于分类。
  data_stale: "数据过期",
};

/**
 * 计算界面上展示的域名状态徽标。
 *
 * 所属账号认证失败时，域名状态停留在上一次成功同步的数据；原标准状态为
 * active 的域名不能再显示为“正常”，改以中性“数据过期”提示。其余状态
 * （被停止解析、宽限、赎回、过期等）本身已是异常信号，保留原状态显示。
 * 账号是否正常由独立的账号状态列/徽标展示。
 */
export function resolveDomainDisplayStatus(
  status: NormalizedStatus,
  accountBlocked: boolean,
): DomainDisplayStatus {
  return accountBlocked && status === "active" ? DATA_STALE_STATUS : status;
}

export const ACCOUNT_STATUSES = ["connected", "error", "unknown"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ACCOUNT_STATUS_FILTER_VALUES = [
  "normal",
  "auth_failed",
  "error",
  "unknown",
  "attention",
] as const;
export type AccountStatusFilter = (typeof ACCOUNT_STATUS_FILTER_VALUES)[number];

export const ACCOUNT_KIND_FILTER_VALUES = ["live", "mock"] as const;
export type AccountKindFilter = (typeof ACCOUNT_KIND_FILTER_VALUES)[number];

export const ACCOUNT_SYNC_FILTER_VALUES = [
  "participating",
  "paused",
  "auth_blocked",
  "fresh",
] as const;
export type AccountSyncFilter = (typeof ACCOUNT_SYNC_FILTER_VALUES)[number];

export const ACCOUNT_SORTS = [
  "account",
  "loginName",
  "email",
  "name",
  "externalId",
  "provider",
  "status",
  "domainCount",
  "lastSync",
  "skipSync",
] as const;
export type AccountSort = (typeof ACCOUNT_SORTS)[number];

export const DOMAIN_ACCOUNT_DISPLAY_STATUSES = [
  "normal",
  "auth_failed",
  "error",
  "unknown",
] as const;
export type DomainAccountDisplayStatus = (typeof DOMAIN_ACCOUNT_DISPLAY_STATUSES)[number];

export const DOMAIN_ACCOUNT_STATUS_LABELS: Record<DomainAccountDisplayStatus, string> = {
  normal: "正常",
  auth_failed: "认证失败",
  error: "需要处理",
  unknown: "未检查",
};

export function resolveDomainAccountDisplayStatus(
  accountStatus: AccountStatus,
  accountBlocked: boolean,
): DomainAccountDisplayStatus {
  if (accountBlocked) return "auth_failed";
  if (accountStatus === "error") return "error";
  if (accountStatus === "unknown") return "unknown";
  return "normal";
}

export const OPERATION_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "presumed_success",
  "partial",
  "failed",
  "interrupted",
] as const;
export type OperationStatus = (typeof OPERATION_STATUSES)[number];

export const OPERATION_ITEM_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "presumed_success",
  "failed",
  "unknown",
  "skipped",
] as const;
export type OperationItemStatus = (typeof OPERATION_ITEM_STATUSES)[number];

export const EXPIRY_WINDOWS = [
  "all",
  "7d",
  "14d",
  "30d",
  "expired",
  "grace",
  "redemption",
] as const;
export type ExpiryWindow = (typeof EXPIRY_WINDOWS)[number];

/** 域名页面到期筛选可选窗口（不含兼容旧参数 all）；与旧界面筛选面板顺序一致。 */
export const DOMAIN_EXPIRY_FILTERS = [
  "expired",
  "7d",
  "14d",
  "30d",
  "grace",
  "redemption",
] as const;
export type DomainExpiryFilter = (typeof DOMAIN_EXPIRY_FILTERS)[number];

const EXPIRY_DAY_MS = 86_400_000;

/** 与域名列表/导出服务端相同的到期窗口匹配口径，供客户端“仅看已选”与分面计数共用。 */
export function matchesDomainExpiry(
  statusNorm: NormalizedStatus,
  expiresAt: string | Date | null | undefined,
  window: DomainExpiryFilter,
  now: number = Date.now(),
): boolean {
  const expires =
    expiresAt instanceof Date
      ? expiresAt.getTime()
      : expiresAt
        ? Date.parse(expiresAt)
        : Number.NaN;
  const hasExpires = Number.isFinite(expires);
  if (window === "expired") {
    return statusNorm === "expired" || (hasExpires && expires < now);
  }
  if (window === "grace" || window === "redemption") {
    return statusNorm === window;
  }
  const days = Number.parseInt(window, 10);
  return (
    statusNorm === "expiring" &&
    hasExpires &&
    expires >= now &&
    expires <= now + days * EXPIRY_DAY_MS
  );
}

export const DOMAIN_SORTS = ["name", "expiresAt", "status", "provider", "updatedAt"] as const;
export type DomainSort = (typeof DOMAIN_SORTS)[number];

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export interface ProviderCapabilities {
  listDomains: boolean;
  getDomain: boolean;
  readNameservers: boolean;
  updateNameservers: boolean;
  dnsRecords: boolean;
  renew: boolean;
}

export const MOCK_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  readNameservers: true,
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const SPACESHIP_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  readNameservers: true,
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const HOSTINGER_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  readNameservers: true,
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const OPENPROVIDER_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  readNameservers: true,
  // 通过 PUT /v1/domains/{id} 写入 name_servers；尚未用真实域名做变更测试。
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const NAMESILO_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  readNameservers: true,
  // 通过 changeNameServers 写入 ns1..ns13；尚未用真实域名做变更测试。
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const WIX_CAPABILITIES: ProviderCapabilities = {
  // Premium Assets V2 自动发现账号下的域名资产；不再依赖人工域名清单。
  listDomains: true,
  getDomain: true,
  // Premium Assets 不含注册商当前委派 NS，读取能力为 false（写入路径保留但未验证）。
  readNameservers: false,
  // 通过 PATCH registered-domain 的 nameServers 写入；仅支持恰好 2 个 NS，真实写入未验证。
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const ULTAHOST_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  // 官方 API 不返回当前名称服务器；读取能力为 false。
  readNameservers: false,
  // 通过 update_nameservers 写入 2–5 个 NS；写后无法回读验证。
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const DYNADOT_CAPABILITIES: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  // GET /domains 与 GET /domains/{domain} 的 glue_info.nameserver_list 返回当前 NS。
  readNameservers: true,
  // 通过 PUT /domains/{domain}/nameservers 写入并回读验证；本轮未用真实账号验证。
  updateNameservers: true,
  dnsRecords: false,
  renew: false,
};

export const UNAVAILABLE_CAPABILITIES: ProviderCapabilities = {
  listDomains: false,
  getDomain: false,
  readNameservers: false,
  updateNameservers: false,
  dnsRecords: false,
  renew: false,
};

export const MAX_NAMESERVER_BATCH = 50;
export const MAX_NAMESERVER_SELECTION = 500;

export const NAMESERVER_BATCH_STATUSES = [
  "pending",
  "running",
  "paused",
  "stopped",
  "completed",
  "partial",
  "failed",
] as const;
export type NameserverBatchStatus = (typeof NAMESERVER_BATCH_STATUSES)[number];

export const NAMESERVER_BATCH_PAUSE_CODES = [
  "rate_limited",
  "auth",
  "interrupted",
  "apply_failed",
] as const;
export type NameserverBatchPauseCode = (typeof NAMESERVER_BATCH_PAUSE_CODES)[number];
