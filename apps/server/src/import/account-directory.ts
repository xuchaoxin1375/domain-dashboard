import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  type AccountImportAction,
  type AccountImportCredentialKind,
  type AccountImportFile,
  type AccountImportPreview,
  type AccountImportRow,
  type AccountProfile,
  type AccountRemovalCandidate,
  type AccountStatus,
  type ApiErrorCode,
  accountIdentityKey,
  normalizeDomainInventory,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { normalizeProfileValue, profileDiffers, profileFromColumns } from "../accounts/profile.js";
import { type Credentials, decryptCredentials } from "../security/credentials.js";
import {
  appendCsvDataRow,
  parseCsv,
  parseCsvRecords,
  removeCsvDataRow,
  replaceCsvDataRow,
} from "./csv.js";

export interface ExistingImportAccount {
  id: string;
  providerId: string;
  kind: string;
  label: string;
  credentials?: Credentials | null;
  domainInventory?: string[];
  profile?: AccountProfile;
}

export interface ExistingImportAccountSource {
  id: string;
  providerId: string;
  kind: string;
  label: string;
  credentialsCiphertext: string;
  domainInventoryJson?: string;
  loginName?: string | null;
  profileEmail?: string | null;
  profileName?: string | null;
  externalId?: string | null;
}

function parseInventoryJson(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string" && item.trim() !== "")
      : [];
  } catch {
    return [];
  }
}

export function existingImportAccountsFromRows(
  rows: ExistingImportAccountSource[],
  masterKey: Buffer,
): ExistingImportAccount[] {
  return rows.map((row) => ({
    id: row.id,
    providerId: row.providerId,
    kind: row.kind,
    label: row.label,
    credentials: decryptCredentials(row.credentialsCiphertext, masterKey),
    domainInventory: parseInventoryJson(row.domainInventoryJson),
    profile: profileFromColumns(row),
  }));
}

export interface ParsedImportRow extends AccountImportRow {
  credentials: Credentials | null;
  /** 仅批量粘贴开启“不检查完整性并保存”后为 true：允许在没有凭据时创建本地 live 账号。 */
  missingCredentials?: boolean;
  domainInventory: string[];
  /** 仅包含本行 CSV 表头存在的资料键；值为归一后的文本或 null。 */
  profile: Partial<AccountProfile>;
  /** 仅资料或显示名变化：应用时只更新资料/显示名，保留连接状态、同步时间与错误记录。 */
  profileOnly: boolean;
  /** 仅显示名变化（label 为显示名，不参与账号身份）。 */
  labelChanged: boolean;
}

export interface ParsedImportFile {
  name: string;
  provider: ProviderId | null;
  rows: ParsedImportRow[];
  preview: AccountImportPreview;
  error: string | null;
  contentHash: string;
}

export class AccountImportError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AccountImportError";
  }
}

export type AccountImportColumns = Record<string, number>;
type Columns = AccountImportColumns;

const SUPPORTED_PROVIDERS = new Set<ProviderId>([
  "spaceship",
  "hostinger",
  "openprovider",
  "namesilo",
  "wix",
  "ultahost",
  "dynadot",
]);
const PROVIDER_ALIASES = new Map<string, ProviderId>([
  ["spaceship", "spaceship"],
  ["hostinger", "hostinger"],
  ["hostiginer", "hostinger"],
  ["hosting", "hostinger"],
  ["openprovider", "openprovider"],
  ["openprov", "openprovider"],
  ["namesilo", "namesilo"],
  ["wix", "wix"],
  ["ultahost", "ultahost"],
  ["dynadot", "dynadot"],
]);
const OPENPROVIDER_HOSTS = new Set(["api.openprovider.eu", "api.sandbox.openprovider.nl"]);
const DEFAULT_OPENPROVIDER_BASE = "https://api.openprovider.eu/v1";

export function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function providerFrom(value: string | undefined): ProviderId | null {
  if (!value) return null;
  return PROVIDER_ALIASES.get(normalize(value)) ?? null;
}

export function isSupportedImportProvider(provider: ProviderId | null): provider is ProviderId {
  return provider !== null && SUPPORTED_PROVIDERS.has(provider);
}

export function buildColumns(header: string[]): Columns {
  const columns: Columns = {};
  header.forEach((value, index) => {
    const key = normalize(value);
    if (key && columns[key] === undefined) columns[key] = index;
  });
  return columns;
}

export function column(columns: Columns, ...names: string[]): number {
  for (const name of names) {
    const index = columns[normalize(name)];
    if (index !== undefined) return index;
  }
  return -1;
}

export function cell(values: string[], index: number): string {
  return index >= 0 ? (values[index] ?? "").trim() : "";
}

export function accountFrom(values: string[], columns: Columns): string {
  return cell(values, column(columns, "account", "username", "user", "login", "email"));
}

/** 现有 live 账号的身份来源：优先 profile.loginName，历史缺失时用 label 兜底。 */
export function existingAccountKey(account: ExistingImportAccount): string | null {
  const raw = account.profile?.loginName?.trim() || account.label.trim();
  if (!raw) return null;
  return accountIdentityKey(account.providerId, raw);
}

export function parseProfileFields(values: string[], columns: Columns): Partial<AccountProfile> {
  const profile: Partial<AccountProfile> = {};
  const loginIndex = column(columns, "account", "username", "user", "login", "email");
  if (loginIndex >= 0) profile.loginName = normalizeProfileValue(cell(values, loginIndex));
  const emailIndex = column(columns, "email");
  if (emailIndex >= 0) profile.email = normalizeProfileValue(cell(values, emailIndex));
  const nameIndex = column(columns, "name");
  if (nameIndex >= 0) profile.name = normalizeProfileValue(cell(values, nameIndex));
  const externalIdIndex = column(columns, "account_id");
  if (externalIdIndex >= 0) {
    profile.externalId = normalizeProfileValue(cell(values, externalIdIndex));
  }
  return profile;
}

function openProviderBase(raw: string): { base: string | null; error: string | null } {
  if (!raw) return { base: DEFAULT_OPENPROVIDER_BASE, error: null };
  let url: URL;
  try {
    url = new URL(raw.includes("://") ? raw : `https://${raw}`);
  } catch {
    return { base: null, error: "endpoint 不是有效 URL。" };
  }
  if (url.protocol !== "https:") return { base: null, error: "endpoint 必须使用 https。" };
  const host = url.hostname.toLowerCase();
  if (!OPENPROVIDER_HOSTS.has(host)) {
    return { base: null, error: `endpoint 主机不受支持：${host}` };
  }
  return { base: `https://${host}/v1`, error: null };
}

export interface CredentialResult {
  credentials: Credentials | null;
  kind: AccountImportCredentialKind;
  message: string | null;
  domainInventory: string[];
  /** 仅因缺少必填凭据而失败；格式或互斥组合非法时为 false，不允许被强制保存放宽。 */
  missingOnly: boolean;
}

const NO_INVENTORY: string[] = [];

export function credentialsFor(
  provider: ProviderId,
  values: string[],
  columns: Columns,
): CredentialResult {
  if (provider === "spaceship") {
    const apiKey = cell(values, column(columns, "api_key", "apikey", "key"));
    const apiSecret = cell(values, column(columns, "api_secret", "apisecret", "secret"));
    if (!apiKey || !apiSecret) {
      return {
        credentials: null,
        kind: "key-secret",
        message: "缺少 api_key 或 api_secret。",
        domainInventory: NO_INVENTORY,
        missingOnly: true,
      };
    }
    return {
      credentials: { apiKey, apiSecret },
      kind: "key-secret",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }

  if (provider === "hostinger") {
    const token =
      cell(values, column(columns, "api_token", "apitoken", "token", "access_token")) ||
      cell(values, column(columns, "api_key", "apikey", "key"));
    if (!token) {
      return {
        credentials: null,
        kind: "token",
        message: "缺少 api_token 或 token。",
        domainInventory: NO_INVENTORY,
        missingOnly: true,
      };
    }
    return {
      credentials: { apiKey: token, apiSecret: "" },
      kind: "token",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }

  if (provider === "namesilo") {
    const apiKey =
      cell(values, column(columns, "api_key", "apikey", "key", "api")) ||
      cell(values, column(columns, "api_token", "apitoken", "token"));
    if (!apiKey) {
      return {
        credentials: null,
        kind: "token",
        message: "缺少 api_key。",
        domainInventory: NO_INVENTORY,
        missingOnly: true,
      };
    }
    return {
      credentials: { apiKey, apiSecret: "" },
      kind: "token",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }

  if (provider === "ultahost") {
    const apiKey =
      cell(values, column(columns, "api_key", "apikey", "key", "api")) ||
      cell(values, column(columns, "api_token", "apitoken", "token", "access_token"));
    if (!apiKey) {
      return {
        credentials: null,
        kind: "token",
        message: "缺少 api_key。",
        domainInventory: NO_INVENTORY,
        missingOnly: true,
      };
    }
    return {
      credentials: { apiKey, apiSecret: "" },
      kind: "token",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }

  if (provider === "wix") {
    const apiKey =
      cell(values, column(columns, "api_key", "apikey", "key", "api")) ||
      cell(values, column(columns, "api_token", "apitoken", "token"));
    const accountId = cell(values, column(columns, "account_id", "accountid", "wix_account_id"));
    const rawDomains = cell(
      values,
      column(columns, "domains", "domain_list", "domainlist", "domain_inventory"),
    );
    const { domains: domainInventory, invalid } = normalizeDomainInventory(
      rawDomains.split(/[\s,;|]+/).filter(Boolean),
    );
    let message: string | null = null;
    if (!apiKey) message = "缺少 api_key。";
    else if (!accountId) message = "缺少 account_id（Wix Account ID）。";
    else if (invalid.length > 0) {
      message = `domains 含无效域名：${invalid.slice(0, 5).join("、")}。`;
    } else if (domainInventory.length > 1000) {
      message = "domains 最多支持 1000 个域名。";
    }
    if (message) {
      const missingOnly =
        (!apiKey || !accountId) && invalid.length === 0 && domainInventory.length <= 1000;
      return {
        credentials: null,
        kind: "account-id-token",
        message,
        domainInventory,
        missingOnly,
      };
    }
    return {
      credentials: { apiKey, apiSecret: "", accountId },
      kind: "account-id-token",
      message: null,
      domainInventory,
      missingOnly: false,
    };
  }

  if (provider === "dynadot") {
    const apiKey = cell(values, column(columns, "api_key", "apikey", "key"));
    const apiSecret = cell(values, column(columns, "api_secret", "apisecret", "secret"));
    if (!apiKey || !apiSecret) {
      return {
        credentials: null,
        kind: "key-secret",
        message: "缺少 api_key 或 api_secret。",
        domainInventory: NO_INVENTORY,
        missingOnly: true,
      };
    }
    return {
      credentials: { apiKey, apiSecret },
      kind: "key-secret",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }

  const username = cell(values, column(columns, "account", "username", "user", "email", "login"));
  const password = cell(values, column(columns, "password", "pass"));
  const token = cell(values, column(columns, "api_token", "apitoken", "token", "access_token"));
  const endpoint = openProviderBase(cell(values, column(columns, "endpoint", "login_url", "url")));
  if (endpoint.error) {
    return {
      credentials: null,
      kind: password ? "username-password" : "token",
      message: endpoint.error,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }
  if (!token && username && password) {
    return {
      credentials: {
        apiKey: username,
        apiSecret: password,
        ...(endpoint.base ? { endpoint: endpoint.base } : {}),
      },
      kind: "username-password",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }
  if (token && !password) {
    return {
      credentials: {
        apiKey: token,
        apiSecret: "",
        ...(endpoint.base ? { endpoint: endpoint.base } : {}),
      },
      kind: "token",
      message: null,
      domainInventory: NO_INVENTORY,
      missingOnly: false,
    };
  }
  return {
    credentials: null,
    kind: "username-password",
    message: "缺少 OpenProvider 用户名/密码或 API Token。",
    domainInventory: NO_INVENTORY,
    missingOnly: !token && !password,
  };
}

function existingForProvider(
  existingAccounts: ExistingImportAccount[],
  provider: ProviderId,
): ExistingImportAccount[] {
  return existingAccounts.filter(
    (account) => account.kind === "live" && account.providerId === provider,
  );
}

export function resolveLabel(
  provider: ProviderId,
  values: string[],
  columns: Columns,
  liveAccount: ExistingImportAccount | null,
  fallbackIndex: number,
): string {
  const explicit = cell(values, column(columns, "label", "account_label"));
  if (explicit) return explicit;
  if (liveAccount) return liveAccount.label;
  const account = accountFrom(values, columns);
  return account || `${PROVIDER_LABELS[provider]} 账号 ${fallbackIndex}`;
}

function resolveTarget(
  provider: ProviderId,
  account: string,
  existingAccounts: ExistingImportAccount[],
  seenAccounts: Set<string>,
): { action: AccountImportAction; existingAccountId: string | null; message: string | null } {
  if (!account.trim()) {
    return { action: "conflict", existingAccountId: null, message: "账号（account）为空。" };
  }
  if (account.length > 320) {
    return {
      action: "conflict",
      existingAccountId: null,
      message: "账号（account）超过 320 字符。",
    };
  }
  const seenKey = accountIdentityKey(provider, account);
  if (seenAccounts.has(seenKey)) {
    return {
      action: "conflict",
      existingAccountId: null,
      message: "同一批导入中同注册商账号重复，请保留一行或调整 account。",
    };
  }
  seenAccounts.add(seenKey);

  // 账号身份按“注册商 + 规范化 account”区分，label 只作显示名；跨注册商同 account 不冲突。
  const sameProvider = existingAccounts.filter((item) => item.providerId === provider);
  const liveMatches = sameProvider.filter(
    (item) => item.kind === "live" && existingAccountKey(item) === seenKey,
  );
  if (liveMatches.length > 1) {
    return {
      action: "conflict",
      existingAccountId: null,
      message: "本地存在多个同注册商同账号的 live 账号，请先处理重复账号。",
    };
  }
  const live = liveMatches[0];
  if (live) {
    return { action: "update", existingAccountId: live.id, message: null };
  }
  const mock = sameProvider.find(
    (item) => item.kind === "mock" && existingAccountKey(item) === seenKey,
  );
  if (mock) {
    return {
      action: "conflict",
      existingAccountId: mock.id,
      message: "同账号 Mock 账号存在，请先删除或调整 account。",
    };
  }
  return { action: "create", existingAccountId: null, message: null };
}

export function fileHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function isSensitiveColumn(header: string): boolean {
  const normalized = normalize(header);
  if (/(key|secret|password|pass|token|credential)/.test(normalized)) return true;
  return /(密码|密钥|令牌)/.test(header);
}

function buildPreview(header: string[], dataRows: string[][]): AccountImportPreview {
  const columns = header.map((value) => value.trim());
  const maskedColumns = columns
    .map((value, index) => (isSensitiveColumn(value) ? index : -1))
    .filter((index) => index >= 0);
  const masked = new Set(maskedColumns);
  const previewRows = dataRows.map((values) =>
    columns.map((_, index) => {
      const value = values[index] ?? "";
      if (masked.has(index)) return value.trim() === "" ? "" : "••••••";
      return value;
    }),
  );
  return { columns, rows: previewRows, maskedColumns };
}

function parseFile(
  directory: string,
  name: string,
  existingAccounts: ExistingImportAccount[],
  seenAccounts: Set<string>,
): ParsedImportFile {
  const filePath = path.join(directory, name);
  let text: string;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch {
    return {
      name,
      provider: null,
      rows: [],
      preview: { columns: [], rows: [], maskedColumns: [] },
      error: "无法读取文件。",
      contentHash: "",
    };
  }
  const hash = fileHash(text);
  const rows = parseCsv(text);
  if (rows.length === 0) {
    return {
      name,
      provider: null,
      rows: [],
      preview: { columns: [], rows: [], maskedColumns: [] },
      error: "CSV 没有数据行。",
      contentHash: hash,
    };
  }
  const header = rows[0] ?? [];
  const dataRows = rows.slice(1);
  const preview = buildPreview(header, dataRows);
  const columns = buildColumns(header);
  const defaultProvider = providerFrom(name.replace(/\.[^.]+$/, ""));
  if (dataRows.length === 0) {
    if (defaultProvider && SUPPORTED_PROVIDERS.has(defaultProvider)) {
      return { name, provider: defaultProvider, rows: [], preview, error: null, contentHash: hash };
    }
    return {
      name,
      provider: null,
      rows: [],
      preview,
      error:
        "无法识别注册商；请把文件名改为 spaceship/hostinger/openprovider/namesilo/wix/ultahost/dynadot，或增加 provider 列。",
      contentHash: hash,
    };
  }

  const prepared: Array<{
    values: string[];
    rowNumber: number;
    provider: ProviderId;
    account: string;
    credentials: CredentialResult;
    profile: Partial<AccountProfile>;
  }> = [];
  for (const [index, values] of dataRows.entries()) {
    const provider =
      providerFrom(cell(values, column(columns, "provider", "registrar"))) ?? defaultProvider;
    if (!provider || !SUPPORTED_PROVIDERS.has(provider)) {
      return {
        name,
        provider: null,
        rows: [],
        preview,
        error:
          "无法识别注册商；请把文件名改为 spaceship/hostinger/openprovider/namesilo/wix/ultahost/dynadot，或增加 provider 列。",
        contentHash: hash,
      };
    }
    prepared.push({
      values,
      rowNumber: index + 1,
      provider,
      account: accountFrom(values, columns),
      credentials: credentialsFor(provider, values, columns),
      profile: parseProfileFields(values, columns),
    });
  }

  const providerCounts = new Map<ProviderId, number>();
  for (const item of prepared) {
    providerCounts.set(item.provider, (providerCounts.get(item.provider) ?? 0) + 1);
  }
  const providers = [...providerCounts.keys()];
  const provider = providers.length === 1 ? (providers[0] ?? null) : null;

  const publicRows: ParsedImportRow[] = [];
  for (const [index, item] of prepared.entries()) {
    const liveForProvider = existingForProvider(existingAccounts, item.provider);
    const identity = item.account ? accountIdentityKey(item.provider, item.account) : null;
    const liveMatches = identity
      ? liveForProvider.filter((account) => existingAccountKey(account) === identity)
      : [];
    const label = resolveLabel(
      item.provider,
      item.values,
      columns,
      liveMatches.length === 1 ? (liveMatches[0] ?? null) : null,
      index + 1,
    );
    const target = resolveTarget(item.provider, item.account, existingAccounts, seenAccounts);
    const live = target.existingAccountId
      ? existingAccounts.find((account) => account.id === target.existingAccountId)
      : null;
    const missing = item.credentials.credentials === null;
    const labelChanged =
      target.action === "update" && live != null && live.kind === "live" && live.label !== label;
    const credentialsUnchanged =
      !missing &&
      target.action === "update" &&
      live != null &&
      live.kind === "live" &&
      live.providerId === item.provider &&
      live.credentials != null &&
      item.credentials.credentials != null &&
      credentialsEqual(
        item.provider,
        live.credentials,
        item.credentials.credentials,
        live.domainInventory ?? [],
        item.credentials.domainInventory,
      );
    const profileKeys = Object.keys(item.profile) as Array<keyof AccountProfile>;
    const profileChanged =
      credentialsUnchanged &&
      live != null &&
      profileDiffers(live.profile ?? profileFromColumns({}), item.profile, profileKeys);
    const unchanged = credentialsUnchanged && !profileChanged && !labelChanged;
    const profileOnly = credentialsUnchanged && !missing && (profileChanged || labelChanged);
    const action = missing
      ? "missing"
      : unchanged
        ? "unchanged"
        : profileOnly
          ? "update"
          : target.action;
    const profileOnlyMessage = profileOnly
      ? profileChanged
        ? "仅账号资料变化：保存后只更新资料并保留连接状态、同步时间与错误记录。"
        : "仅账号显示名变化：保存后只更新显示名并保留连接状态、同步时间与错误记录。"
      : null;
    const messages = [
      target.message,
      missing ? item.credentials.message : null,
      unchanged ? "配置与本地账号一致，无需导入。" : null,
      profileOnlyMessage,
    ].filter((message): message is string => Boolean(message));

    publicRows.push({
      file: name,
      fileHash: hash,
      row: item.rowNumber,
      provider: item.provider,
      label,
      action,
      existingAccountId: target.existingAccountId,
      renamedFrom: null,
      hasCredentials: !missing,
      credentialKind: item.credentials.kind,
      message: messages.length > 0 ? messages.join(" ") : null,
      credentials: item.credentials.credentials,
      domainInventory: item.credentials.domainInventory,
      profile: item.profile,
      profileOnly,
      labelChanged,
    });
  }

  return { name, provider, rows: publicRows, preview, error: null, contentHash: hash };
}

function credentialKey(
  provider: ProviderId,
  credentials: Credentials,
  domainInventory: string[] = [],
): string {
  const endpoint =
    provider === "openprovider" ? (credentials.endpoint ?? DEFAULT_OPENPROVIDER_BASE) : "";
  const wixAccountId = provider === "wix" ? (credentials.accountId ?? "") : "";
  const inventory = provider === "wix" ? domainInventory : [];
  // OpenProvider 用户名/密码登录时 apiKey 是登录名，大小写差异不构成凭据变化。
  const apiKey =
    provider === "openprovider" && credentials.apiSecret
      ? credentials.apiKey.toLowerCase()
      : credentials.apiKey;
  return JSON.stringify([apiKey, credentials.apiSecret, endpoint, wixAccountId, inventory]);
}

export function credentialsEqual(
  provider: ProviderId,
  left: Credentials,
  right: Credentials,
  leftInventory: string[] = [],
  rightInventory: string[] = [],
): boolean {
  return (
    credentialKey(provider, left, leftInventory) === credentialKey(provider, right, rightInventory)
  );
}

export function readImportDirectory(
  directory: string,
  existingAccounts: ExistingImportAccount[],
): ParsedImportFile[] {
  let entries: fs.Dirent[];
  try {
    if (!fs.statSync(directory).isDirectory()) {
      throw new AccountImportError("CONFIG_NOT_FOUND", `账号配置路径不是目录：${directory}`);
    }
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error instanceof AccountImportError) throw error;
    throw new AccountImportError("CONFIG_NOT_FOUND", `账号配置目录不存在：${directory}`);
  }

  const seenAccounts = new Set<string>();
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".csv"))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => parseFile(directory, name, existingAccounts, seenAccounts));
}

export function directoryFingerprint(files: ParsedImportFile[]): string {
  return createHash("sha256")
    .update(JSON.stringify(files.map((file) => [file.name, file.contentHash, file.error ?? ""])))
    .digest("hex")
    .slice(0, 16);
}

function freshImportBlockedReason(files: ParsedImportFile[]): string | null {
  if (files.length === 0) return "目录中没有 CSV 文件，无法全新导入。";
  const invalid = files.find((file) => file.error);
  if (invalid) {
    return `配置文件 ${invalid.name} 无法解析：${invalid.error ?? "未知错误"}，无法全新导入。`;
  }
  return null;
}

export interface FreshImportPreview {
  importableCount: number;
  skippedCount: number;
  blockedReason: string | null;
}

export function freshImportableRows(files: ParsedImportFile[]): ParsedImportRow[] {
  return files
    .flatMap((file) => file.rows)
    .filter((row) => row.action === "create" && row.credentials !== null);
}

export function freshImportPreview(files: ParsedImportFile[]): FreshImportPreview {
  const blockedReason = freshImportBlockedReason(files);
  if (blockedReason) return { importableCount: 0, skippedCount: 0, blockedReason };
  const total = files.reduce((sum, file) => sum + file.rows.length, 0);
  const importable = freshImportableRows(files).length;
  return {
    importableCount: importable,
    skippedCount: total - importable,
    blockedReason: null,
  };
}

export function readImportRow(
  directory: string,
  existingAccounts: ExistingImportAccount[],
  fileName: string,
  expectedHash: string,
  rowNumber: number,
): ParsedImportRow {
  if (
    fileName !== path.basename(fileName) ||
    fileName.includes("..") ||
    fileName.includes("/") ||
    fileName.includes("\\")
  ) {
    throw new AccountImportError("CONFIG_INVALID", "文件名不合法。");
  }
  const file = readImportDirectory(directory, existingAccounts).find(
    (item) => item.name === fileName,
  );
  if (!file) throw new AccountImportError("IMPORT_FILE_NOT_FOUND", `配置文件中没有 ${fileName}。`);
  if (file.error) throw new AccountImportError("CONFIG_INVALID", file.error);
  const row = file.rows.find((item) => item.row === rowNumber);
  if (!row) {
    throw new AccountImportError("IMPORT_ROW_NOT_FOUND", `配置文件中没有第 ${rowNumber} 行。`);
  }
  if (row.fileHash !== expectedHash) {
    throw new AccountImportError("CONFIG_CHANGED", "配置文件已变化，请重新读取后再导入。");
  }
  return row;
}

export function publicImportFile(file: ParsedImportFile): AccountImportFile {
  return {
    name: file.name,
    fileHash: file.contentHash,
    provider: file.provider,
    error: file.error,
    preview: file.preview,
    rows: file.rows.map((row) => {
      const {
        credentials: _credentials,
        domainInventory: _domainInventory,
        profile: _profile,
        profileOnly: _profileOnly,
        labelChanged: _labelChanged,
        ...publicRow
      } = row;
      return publicRow;
    }),
  };
}

export interface RemovableAccountRow {
  id: string;
  providerId: string;
  kind: string;
  label: string;
  status: string;
  accountBlocked: boolean;
  lastListSyncAt: Date | null;
  domainCount: number;
}

export interface RemovedAccountsResult {
  removedAccounts: AccountRemovalCandidate[];
  removalBlockedReason: string | null;
}

/**
 * 推断配置目录中已消失的 live 账号。
 * 文件损坏或目录为空时不推断，避免临时异常导致误删候选。
 */
export function findRemovedAccounts(
  files: ParsedImportFile[],
  accounts: RemovableAccountRow[],
): RemovedAccountsResult {
  if (files.length === 0) {
    return {
      removedAccounts: [],
      removalBlockedReason: "目录中没有 CSV 文件，暂不推断已移除账号。",
    };
  }
  const invalid = files.find((file) => file.error);
  if (invalid) {
    return {
      removedAccounts: [],
      removalBlockedReason: `配置文件 ${invalid.name} 无法解析：${invalid.error ?? "未知错误"}，暂不推断已移除账号。`,
    };
  }
  const matched = new Set<string>();
  for (const file of files) {
    for (const row of file.rows) {
      if (row.existingAccountId) matched.add(`${row.provider}:${row.existingAccountId}`);
    }
  }
  const removedAccounts = accounts
    .filter(
      (account) => account.kind === "live" && !matched.has(`${account.providerId}:${account.id}`),
    )
    .map((account) => ({
      accountId: account.id,
      provider: account.providerId as ProviderId,
      label: account.label,
      status: account.status as AccountStatus,
      accountBlocked: account.accountBlocked,
      domainCount: account.domainCount,
      lastListSyncAt: account.lastListSyncAt ? account.lastListSyncAt.toISOString() : null,
    }));
  return { removedAccounts, removalBlockedReason: null };
}

function writeConfigFileAtomic(
  filePath: string,
  originalText: string,
  nextText: string,
  purpose = "移除",
): void {
  const fileName = path.basename(filePath);
  const tempPath = path.join(path.dirname(filePath), `.${fileName}.${randomUUID()}.tmp`);
  let mode: number | undefined;
  try {
    mode = fs.statSync(filePath).mode;
  } catch {
    mode = undefined;
  }
  try {
    fs.writeFileSync(tempPath, nextText, {
      encoding: "utf8",
      ...(mode === undefined ? {} : { mode }),
    });
    if (mode !== undefined) {
      try {
        fs.chmodSync(tempPath, mode);
      } catch {
        /* Windows 上保留默认权限即可 */
      }
    }
    let current: string;
    try {
      current = fs.readFileSync(filePath, "utf8");
    } catch {
      throw new AccountImportError(
        "CONFIG_CHANGED",
        `配置文件已不存在或被修改，请重新读取后再${purpose}。`,
      );
    }
    if (current !== originalText) {
      throw new AccountImportError("CONFIG_CHANGED", `配置文件已变化，请重新读取后再${purpose}。`);
    }
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      /* 清理临时文件失败不覆盖原始错误 */
    }
    if (error instanceof AccountImportError) throw error;
    throw new AccountImportError(
      "CONFIG_WRITE_FAILED",
      `无法写入配置文件 ${fileName}：${error instanceof Error ? error.message : "未知错误"}`,
    );
  }
}

function assertConfigDirectory(directory: string): void {
  try {
    if (!fs.statSync(directory).isDirectory()) {
      throw new AccountImportError("CONFIG_NOT_FOUND", `账号配置路径不是目录：${directory}`);
    }
  } catch (error) {
    if (error instanceof AccountImportError) throw error;
    throw new AccountImportError("CONFIG_NOT_FOUND", `账号配置目录不存在：${directory}`);
  }
}

function configFilePath(directory: string, fileName: string): string {
  if (
    fileName !== path.basename(fileName) ||
    fileName.includes("..") ||
    fileName.includes("/") ||
    fileName.includes("\\")
  ) {
    throw new AccountImportError("CONFIG_INVALID", "文件名不合法。");
  }
  return path.join(directory, fileName);
}

export type SaveImportRowInput =
  | { mode: "create"; file: string; fileHash: string; values: string[] }
  | { mode: "update"; file: string; fileHash: string; row: number; values: string[] };

/**
 * 写回单条 CSV 配置行：编辑现有行或追加新行；保留表头、BOM、其他行、换行与引号，
 * 敏感列留空时保留原值；写前校验文件哈希与注册商凭据规则，不测试连接、不同步。
 */
export interface SaveImportRowResult {
  file: string;
  row: number;
  rollback: () => void;
}

export function saveImportRow(directory: string, input: SaveImportRowInput): SaveImportRowResult {
  assertConfigDirectory(directory);
  const filePath = configFilePath(directory, input.file);
  let originalText: string;
  try {
    originalText = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new AccountImportError("IMPORT_FILE_NOT_FOUND", `配置文件中没有 ${input.file}。`);
    }
    throw new AccountImportError("CONFIG_WRITE_FAILED", `无法读取配置文件 ${input.file}。`);
  }
  if (fileHash(originalText) !== input.fileHash) {
    throw new AccountImportError("CONFIG_CHANGED", "配置文件已变化，请重新读取后再保存。");
  }
  const records = parseCsvRecords(originalText);
  const header = records[0]?.values ?? [];
  if (records.length === 0 || header.length === 0 || header.every((value) => value.trim() === "")) {
    throw new AccountImportError("CONFIG_INVALID", "CSV 表头为空，无法保存配置行。");
  }
  if (input.values.length !== header.length) {
    throw new AccountImportError(
      "VALIDATION_ERROR",
      `字段数量与表头不一致（需要 ${header.length} 列，收到 ${input.values.length} 列）。`,
    );
  }
  const values = input.values.map((value) => String(value));
  let targetRow: number;
  if (input.mode === "update") {
    const record = records[input.row];
    if (!record) {
      throw new AccountImportError("IMPORT_ROW_NOT_FOUND", `配置文件中没有第 ${input.row} 行。`);
    }
    header.forEach((columnName, index) => {
      if (isSensitiveColumn(columnName) && values[index] === "") {
        values[index] = record.values[index] ?? "";
      }
    });
    targetRow = input.row;
  } else {
    targetRow = records.length;
  }
  if (values.every((value) => value.trim() === "")) {
    throw new AccountImportError("VALIDATION_ERROR", "配置行不能为空。");
  }
  const columns = buildColumns(header);
  const defaultProvider = providerFrom(path.basename(input.file, path.extname(input.file)));
  const provider =
    providerFrom(cell(values, column(columns, "provider", "registrar"))) ?? defaultProvider;
  if (!provider || !SUPPORTED_PROVIDERS.has(provider)) {
    throw new AccountImportError(
      "VALIDATION_ERROR",
      "无法识别注册商；请在 provider 列填写支持的注册商或使用对应文件名。",
    );
  }
  const account = accountFrom(values, columns);
  if (!account) {
    throw new AccountImportError("VALIDATION_ERROR", "缺少账号（account）。");
  }
  if (account.length > 320) {
    throw new AccountImportError("VALIDATION_ERROR", "账号（account）超过 320 字符。");
  }
  const explicitLabel = cell(values, column(columns, "label", "account_label"));
  if (explicitLabel.length > 80) {
    throw new AccountImportError("VALIDATION_ERROR", "显示名（label）超过 80 字符。");
  }
  const credentialResult = credentialsFor(provider, values, columns);
  if (!credentialResult.credentials) {
    throw new AccountImportError(
      "VALIDATION_ERROR",
      credentialResult.message ?? "凭据不完整或格式不正确。",
    );
  }
  const nextText =
    input.mode === "update"
      ? replaceCsvDataRow(originalText, targetRow, values)
      : appendCsvDataRow(originalText, values);
  writeConfigFileAtomic(filePath, originalText, nextText, "保存");
  return {
    file: input.file,
    row: targetRow,
    rollback: () => {
      let current: string;
      try {
        current = fs.readFileSync(filePath, "utf8");
      } catch {
        throw new AccountImportError(
          "CONFIG_CHANGED",
          `配置文件 ${input.file} 已不存在，无法恢复。`,
        );
      }
      if (current !== nextText) {
        throw new AccountImportError("CONFIG_CHANGED", `配置文件 ${input.file} 已变化，无法恢复。`);
      }
      writeConfigFileAtomic(filePath, nextText, originalText, "恢复");
    },
  };
}

export interface RemovedConfigRowResult {
  removed: boolean;
  file: string | null;
  row: number | null;
}

/**
 * 从配置目录中删除匹配该账号的 CSV 行。
 * 通过导入解析结果按账号 ID 定位，避免依赖文件内固定行号或标签列；行已不存在时返回 removed=false。
 */
export function removeAccountConfigRow(
  directory: string,
  existingAccounts: ExistingImportAccount[],
  accountId: string,
  provider: ProviderId,
): RemovedConfigRowResult {
  const files = readImportDirectory(directory, existingAccounts);
  const matches = files.flatMap((file) =>
    file.error
      ? []
      : file.rows
          .filter((row) => row.existingAccountId === accountId && row.provider === provider)
          .map((row) => ({ file, row })),
  );
  if (matches.length === 0) return { removed: false, file: null, row: null };
  if (matches.length > 1) {
    throw new AccountImportError("CONFIG_INVALID", "配置文件中存在多行匹配该账号，未修改文件。");
  }
  const matched = matches[0];
  if (!matched) return { removed: false, file: null, row: null };
  const filePath = path.join(directory, matched.file.name);
  let originalText: string;
  try {
    originalText = fs.readFileSync(filePath, "utf8");
  } catch {
    throw new AccountImportError("CONFIG_WRITE_FAILED", `无法读取配置文件 ${matched.file.name}。`);
  }
  if (fileHash(originalText) !== matched.row.fileHash) {
    throw new AccountImportError("CONFIG_CHANGED", "配置文件已变化，请重新读取后再移除。");
  }
  let nextText: string;
  try {
    nextText = removeCsvDataRow(originalText, matched.row.row);
  } catch {
    throw new AccountImportError(
      "CONFIG_INVALID",
      `无法定位配置文件 ${matched.file.name} 第 ${matched.row.row} 行。`,
    );
  }
  writeConfigFileAtomic(filePath, originalText, nextText);
  return { removed: true, file: matched.file.name, row: matched.row.row };
}
