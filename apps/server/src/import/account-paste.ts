import fs from "node:fs";
import path from "node:path";
import {
  type AccountImportCredentialKind,
  type AccountPasteAction,
  type AccountPasteApplyRequest,
  type AccountPasteApplyResult,
  type AccountPasteRowResult,
  type AccountPasteSummary,
  type AccountPasteTable,
  type AccountPasteTarget,
  type AccountPasteValidation,
  type AccountProfile,
  accountIdentityKey,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { normalizeProfileValue, profileFromColumns } from "../accounts/profile.js";
import { listAccountRows } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import type { Credentials } from "../security/credentials.js";
import { credentialsCompleteFor } from "../security/credentials.js";
import {
  AccountImportError,
  accountFrom,
  buildColumns,
  cell,
  column,
  credentialsEqual,
  credentialsFor,
  type ExistingImportAccount,
  existingAccountKey,
  existingImportAccountsFromRows,
  fileHash,
  normalize,
  type ParsedImportRow,
  providerFrom,
  readImportDirectory,
} from "./account-directory.js";
import { buildImportList } from "./account-list.js";
import {
  createBackupFile,
  resolveAccountTarget,
  type TargetResolution,
  writeTargetBytesAtomic,
} from "./account-upload.js";
import { parseCsvRecords, serializeCsvRecord } from "./csv.js";
import { applyParsedImportRow } from "./row-save.js";

export interface AccountPasteLogger {
  error(details: Record<string, unknown>, message: string): void;
}

type ExplicitAuthField = "api_key" | "api_token" | "password";

interface PasteRowInternal {
  row: number;
  provider: ProviderId | null;
  account: string;
  label: string;
  action: AccountPasteAction;
  existingAccountId: string | null;
  targetFile: string | null;
  backupFile: string | null;
  message: string | null;
  credentials: Credentials | null;
  credentialKind: AccountImportCredentialKind;
  domainInventory: string[];
  profile: Partial<AccountProfile>;
  profileOnly: boolean;
  labelChanged: boolean;
  identityKey: string | null;
  explicitCredentialFields: ReadonlySet<ExplicitAuthField>;
  missingCredentials: boolean;
  rawValues: string[];
}

export interface AccountPasteAnalysisOptions {
  allowMissingCredentials?: boolean;
}

interface PasteTargetInternal {
  provider: ProviderId;
  targetFile: string;
  targetExists: boolean;
  targetFileHash: string | null;
  backupFile: string | null;
  pendingRows: number;
}

interface PasteAnalysis {
  directory: string;
  columns: string[];
  rows: PasteRowInternal[];
  targets: PasteTargetInternal[];
  errors: string[];
  summary: AccountPasteSummary;
}

interface PreparedTable {
  headers: string[];
  dataRows: string[][];
  columns: Record<string, number>;
  errors: string[];
}

const MAX_ROWS = 10_000;
const MAX_COLUMNS = 100;
const MAX_CELL_LENGTH = 65_535;
const MAX_ACCOUNT_LENGTH = 320;
const MAX_LABEL_LENGTH = 80;

const PASTE_HEADER_ALIASES: Record<string, readonly string[]> = {
  provider: ["provider", "registrar"],
  account: ["account", "username", "user", "login", "email"],
  label: ["label", "account_label"],
  password: ["password", "pass"],
  apikey: ["apikey", "key", "api"],
  apisecret: ["apisecret", "secret"],
  apitoken: ["apitoken", "token", "access_token"],
  accountid: ["accountid", "wix_account_id"],
  endpoint: ["endpoint", "login_url", "url"],
  domains: ["domains", "domain_list", "domainlist", "domain_inventory"],
};

const API_KEY_ALIASES = ["api_key", "apikey", "key", "api"] as const;
const API_SECRET_ALIASES = ["api_secret", "apisecret", "secret"] as const;
const API_TOKEN_ALIASES = ["api_token", "apitoken", "token", "access_token"] as const;
const PASSWORD_ALIASES = ["password", "pass"] as const;
const ACCOUNT_ID_ALIASES = ["account_id", "accountid", "wix_account_id"] as const;
const ENDPOINT_ALIASES = ["endpoint", "login_url", "url"] as const;
const DOMAINS_ALIASES = ["domains", "domain_list", "domainlist", "domain_inventory"] as const;

function aliasKeySet(...groups: readonly (readonly string[])[]): Set<string> {
  return new Set(groups.flat().map((alias) => normalize(alias)));
}

const KEY_SECRET_COLUMN_KEYS = aliasKeySet(API_KEY_ALIASES, API_SECRET_ALIASES);
const TOKEN_COLUMN_KEYS = aliasKeySet(API_KEY_ALIASES, API_TOKEN_ALIASES);
const WIX_COLUMN_KEYS = aliasKeySet(
  API_KEY_ALIASES,
  API_TOKEN_ALIASES,
  ACCOUNT_ID_ALIASES,
  DOMAINS_ALIASES,
);
const OPENPROVIDER_PASSWORD_COLUMN_KEYS = aliasKeySet(PASSWORD_ALIASES, ENDPOINT_ALIASES);
const OPENPROVIDER_TOKEN_COLUMN_KEYS = aliasKeySet(API_TOKEN_ALIASES, ENDPOINT_ALIASES);
const OPENPROVIDER_COLUMN_KEYS = aliasKeySet(PASSWORD_ALIASES, API_TOKEN_ALIASES, ENDPOINT_ALIASES);
const API_KEY_COLUMN_KEY = normalize("api_key");
const API_TOKEN_COLUMN_KEY = normalize("api_token");

function providerUsesTokenAlternatives(provider: ProviderId): boolean {
  return (
    provider === "hostinger" ||
    provider === "namesilo" ||
    provider === "ultahost" ||
    provider === "wix"
  );
}

function credentialColumnKeysFor(
  provider: ProviderId,
  kind: AccountImportCredentialKind,
): Set<string> {
  if (provider === "spaceship" || provider === "dynadot") return KEY_SECRET_COLUMN_KEYS;
  if (provider === "wix") return WIX_COLUMN_KEYS;
  if (provider === "openprovider") {
    return kind === "username-password"
      ? OPENPROVIDER_PASSWORD_COLUMN_KEYS
      : OPENPROVIDER_TOKEN_COLUMN_KEYS;
  }
  return TOKEN_COLUMN_KEYS;
}

/** 该注册商下所有可能承载凭据的列；用于更新时保留未填写字段、清掉与当前凭据方式冲突的旧列。 */
function providerCredentialColumnKeys(provider: ProviderId): Set<string> {
  if (provider === "spaceship" || provider === "dynadot") return KEY_SECRET_COLUMN_KEYS;
  if (provider === "wix") return WIX_COLUMN_KEYS;
  if (provider === "openprovider") return OPENPROVIDER_COLUMN_KEYS;
  return TOKEN_COLUMN_KEYS;
}

function credentialKindFor(
  provider: ProviderId,
  credentials: Credentials,
): AccountImportCredentialKind {
  if (provider === "spaceship" || provider === "dynadot") return "key-secret";
  if (provider === "wix") return "account-id-token";
  if (provider === "openprovider") {
    return credentials.apiSecret ? "username-password" : "token";
  }
  return "token";
}

function hasExplicitCredentialInput(values: string[], columns: ReturnType<typeof buildColumns>) {
  for (const aliases of [
    API_KEY_ALIASES,
    API_SECRET_ALIASES,
    API_TOKEN_ALIASES,
    PASSWORD_ALIASES,
    ACCOUNT_ID_ALIASES,
    ENDPOINT_ALIASES,
    DOMAINS_ALIASES,
  ]) {
    const index = column(columns, ...aliases);
    if (index >= 0 && cell(values, index) !== "") return true;
  }
  return false;
}

function hasCredentialValue(
  values: readonly string[],
  columns: ReturnType<typeof buildColumns>,
  aliases: readonly string[],
): boolean {
  const index = column(columns, ...aliases);
  return index >= 0 && (values[index] ?? "").trim() !== "";
}

/**
 * 填入本地已有凭据，供更新行只补充用户未明确提供的字段。
 * 列不存在时按规范列名追加到临时值表末尾，避免“列整列留空”时无法沿用已有凭据。
 */
function fillCredentialValue(
  values: string[],
  columns: ReturnType<typeof buildColumns>,
  aliases: readonly string[],
  canonicalHeader: string,
  value: string | null | undefined,
): boolean {
  if (!value) return false;
  const index = column(columns, ...aliases);
  if (index >= 0) {
    if (cell(values, index) !== "") return false;
    values[index] = value;
    return true;
  }
  values.push(value);
  columns[normalize(canonicalHeader)] = values.length - 1;
  return true;
}

function mergeExistingCredentialValues(
  provider: ProviderId,
  values: readonly string[],
  columns: ReturnType<typeof buildColumns>,
  existing: ExistingImportAccount,
): { values: string[]; columns: ReturnType<typeof buildColumns> } {
  const credentials = existing.credentials;
  const next = [...values];
  const nextColumns = { ...columns };
  if (!credentials) return { values: next, columns: nextColumns };
  const fill = (
    aliases: readonly string[],
    canonicalHeader: string,
    value: string | null | undefined,
  ) => {
    fillCredentialValue(next, nextColumns, aliases, canonicalHeader, value);
  };

  if (provider === "spaceship" || provider === "dynadot") {
    fill(API_KEY_ALIASES, "api_key", credentials.apiKey);
    fill(API_SECRET_ALIASES, "api_secret", credentials.apiSecret);
  } else if (provider === "hostinger") {
    if (
      !hasCredentialValue(next, nextColumns, API_TOKEN_ALIASES) &&
      !hasCredentialValue(next, nextColumns, API_KEY_ALIASES)
    ) {
      fill(API_TOKEN_ALIASES, "api_token", credentials.apiKey);
    }
  } else if (provider === "namesilo" || provider === "ultahost") {
    if (
      !hasCredentialValue(next, nextColumns, API_KEY_ALIASES) &&
      !hasCredentialValue(next, nextColumns, API_TOKEN_ALIASES)
    ) {
      fill(API_KEY_ALIASES, "api_key", credentials.apiKey);
    }
  } else if (provider === "wix") {
    if (
      !hasCredentialValue(next, nextColumns, API_KEY_ALIASES) &&
      !hasCredentialValue(next, nextColumns, API_TOKEN_ALIASES)
    ) {
      fill(API_KEY_ALIASES, "api_key", credentials.apiKey);
    }
    fill(ACCOUNT_ID_ALIASES, "account_id", credentials.accountId ?? "");
    if (!hasCredentialValue(next, nextColumns, DOMAINS_ALIASES)) {
      fill(DOMAINS_ALIASES, "domains", (existing.domainInventory ?? []).join(","));
    }
  } else if (provider === "openprovider") {
    const hasPassword = hasCredentialValue(next, nextColumns, PASSWORD_ALIASES);
    const hasToken = hasCredentialValue(next, nextColumns, API_TOKEN_ALIASES);
    if (!hasPassword && !hasToken) {
      if (credentials.apiSecret) fill(PASSWORD_ALIASES, "password", credentials.apiSecret);
      else fill(API_TOKEN_ALIASES, "api_token", credentials.apiKey);
    }
    fill(ENDPOINT_ALIASES, "endpoint", credentials.endpoint ?? "");
  }
  return { values: next, columns: nextColumns };
}

function emptySummary(): AccountPasteSummary {
  return { create: 0, update: 0, unchanged: 0, deduped: 0, invalid: 0 };
}

function summarize(rows: readonly PasteRowInternal[]): AccountPasteSummary {
  const summary = emptySummary();
  for (const row of rows) {
    switch (row.action) {
      case "create":
        summary.create += 1;
        break;
      case "update":
        summary.update += 1;
        break;
      case "unchanged":
        summary.unchanged += 1;
        break;
      case "deduped":
        summary.deduped += 1;
        break;
      case "invalid":
        summary.invalid += 1;
        break;
    }
  }
  return summary;
}

function toPublicRow(row: PasteRowInternal): AccountPasteRowResult {
  return {
    row: row.row,
    provider: row.provider,
    account: row.account,
    label: row.label,
    action: row.action,
    existingAccountId: row.existingAccountId,
    targetFile: row.targetFile,
    backupFile: row.backupFile,
    message: row.message,
    missingCredentials: row.missingCredentials,
  };
}

function toPublicTarget(target: PasteTargetInternal): AccountPasteTarget {
  return {
    provider: target.provider,
    file: target.targetFile,
    exists: target.targetExists,
    fileHash: target.targetFileHash,
    backupFile: target.backupFile,
    pendingRows: target.pendingRows,
  };
}

function prepareTable(table: AccountPasteTable): PreparedTable {
  const headers = table.columns.map((value) => value.trim());
  const errors: string[] = [];
  if (headers.length === 0) {
    errors.push("粘贴表缺少表头。");
  }
  if (headers.length > MAX_COLUMNS) {
    errors.push(`粘贴表最多支持 ${MAX_COLUMNS} 列。`);
  }
  if (table.rows.length > MAX_ROWS) {
    errors.push(`粘贴表最多支持 ${MAX_ROWS} 行数据。`);
  }
  const seenHeaderKeys = new Map<string, number>();
  headers.forEach((header, index) => {
    if (!header) {
      errors.push(`表头第 ${index + 1} 列名称为空。`);
      return;
    }
    const key = normalize(header) || header.toLowerCase();
    const firstIndex = seenHeaderKeys.get(key);
    if (firstIndex !== undefined) {
      errors.push(`表头第 ${index + 1} 列列名重复：${header}（与第 ${firstIndex + 1} 列冲突）。`);
      return;
    }
    seenHeaderKeys.set(key, index);
  });

  const dataRows = table.rows.filter((values) => values.some((value) => value.trim() !== ""));
  if (dataRows.length > MAX_ROWS) {
    errors.push(`粘贴表最多支持 ${MAX_ROWS} 行数据。`);
  }
  if (dataRows.length === 0 && errors.length === 0) {
    errors.push("粘贴表没有数据行。");
  }
  dataRows.forEach((values, rowIndex) => {
    values.forEach((value, columnIndex) => {
      if (value.length > MAX_CELL_LENGTH) {
        errors.push(`第 ${rowIndex + 1} 行第 ${columnIndex + 1} 列超过 ${MAX_CELL_LENGTH} 字符。`);
      }
    });
  });

  const columns = buildColumns(headers);
  if (column(columns, "provider", "registrar") < 0) {
    errors.push("缺少必需列：provider。");
  }
  if (column(columns, "account") < 0) {
    errors.push("缺少必需列：account（账号）。");
  }
  return { headers, dataRows, columns, errors };
}

/**
 * 批量粘贴把“空单元格/未提供的列”视为未填写：只有非空值才作为更新依据，
 * 避免用最少字段覆盖本地已有的邮箱、客户 ID 等更完整资料。
 */
function parseProvidedProfileFields(
  values: string[],
  columns: ReturnType<typeof buildColumns>,
): Partial<AccountProfile> {
  const profile: Partial<AccountProfile> = {};
  const set = (key: keyof AccountProfile, aliases: readonly string[]) => {
    const index = column(columns, ...aliases);
    if (index < 0) return;
    const value = normalizeProfileValue(cell(values, index));
    if (value !== null) profile[key] = value;
  };
  set("loginName", ["account", "username", "user", "login", "email"]);
  set("email", ["email"]);
  set("name", ["name"]);
  set("externalId", ["account_id"]);
  return profile;
}

/** 登录名与邮箱只比较大小写不敏感值；账号身份本身已忽略大小写，仅大小写差异不算资料更新。 */
function pasteProfileDiffers(current: AccountProfile, next: Partial<AccountProfile>): boolean {
  for (const key of Object.keys(next) as Array<keyof AccountProfile>) {
    const value = normalizeProfileValue(next[key]);
    if (value === null) continue;
    const currentValue = normalizeProfileValue(current[key]);
    if (currentValue === value) continue;
    if (
      (key === "loginName" || key === "email") &&
      currentValue !== null &&
      currentValue.toLowerCase() === value.toLowerCase()
    ) {
      continue;
    }
    return true;
  }
  return false;
}

function analyzePaste(
  directory: string,
  table: AccountPasteTable,
  existingAccounts: readonly ExistingImportAccount[],
  now: Date,
  options: AccountPasteAnalysisOptions = {},
): PasteAnalysis {
  const prepared = prepareTable(table);
  if (prepared.errors.length > 0) {
    return {
      directory,
      columns: prepared.headers,
      rows: [],
      targets: [],
      errors: prepared.errors,
      summary: emptySummary(),
    };
  }

  const directoryFiles = readImportDirectory(directory, []);
  const { headers, dataRows, columns } = prepared;
  const providerColumn = column(columns, "provider", "registrar");
  const labelColumn = column(columns, "label", "account_label");
  const liveAccounts = existingAccounts.filter((account) => account.kind === "live");
  const liveByKey = new Map<string, ExistingImportAccount[]>();
  for (const account of liveAccounts) {
    const key = existingAccountKey(account);
    if (!key) continue;
    const list = liveByKey.get(key) ?? [];
    list.push(account);
    liveByKey.set(key, list);
  }

  const rows: PasteRowInternal[] = [];
  dataRows.forEach((values, index) => {
    const rowNumber = index + 1;
    const reasons: string[] = [];
    if (values.length !== headers.length) {
      reasons.push(`列数与表头不一致（表头 ${headers.length} 列，本行 ${values.length} 列）。`);
    }
    const rawProvider = cell(values, providerColumn);
    let provider: ProviderId | null = null;
    if (!rawProvider) {
      reasons.push("缺少注册商（provider）。");
    } else {
      provider = providerFrom(rawProvider);
      if (!provider) reasons.push("provider 列值不是受支持的注册商。");
    }
    const account = accountFrom(values, columns);
    if (!account) {
      reasons.push("缺少账号（account）。");
    } else if (account.length > MAX_ACCOUNT_LENGTH) {
      reasons.push(`账号（account）超过 ${MAX_ACCOUNT_LENGTH} 字符。`);
    }
    const explicitLabel = cell(values, labelColumn);
    if (explicitLabel.length > MAX_LABEL_LENGTH) {
      reasons.push(`显示名（label）超过 ${MAX_LABEL_LENGTH} 字符。`);
    }
    const profile = parseProvidedProfileFields(values, columns);
    const identityKey =
      provider && account && account.length <= MAX_ACCOUNT_LENGTH
        ? accountIdentityKey(provider, account)
        : null;
    const matches = identityKey ? (liveByKey.get(identityKey) ?? []) : [];
    const singleExisting =
      provider && matches.length === 1 && matches[0]?.credentials ? matches[0] : null;
    const explicitCredentialInput = hasExplicitCredentialInput(values, columns);
    const explicitCredentialFields = new Set<ExplicitAuthField>();
    if (hasCredentialValue(values, columns, API_KEY_ALIASES)) {
      explicitCredentialFields.add("api_key");
    }
    if (hasCredentialValue(values, columns, API_TOKEN_ALIASES)) {
      explicitCredentialFields.add("api_token");
    }
    if (hasCredentialValue(values, columns, PASSWORD_ALIASES)) {
      explicitCredentialFields.add("password");
    }
    let resolvedValues = [...values];
    let resolvedColumns = columns;
    let credentialResult: ReturnType<typeof credentialsFor> | null = null;
    let missingCredentials = false;
    let missingCredentialsMessage: string | null = null;
    if (provider) {
      if (singleExisting) {
        const existingCredentials = singleExisting.credentials;
        const merged = mergeExistingCredentialValues(
          provider,
          resolvedValues,
          columns,
          singleExisting,
        );
        resolvedValues = merged.values;
        resolvedColumns = merged.columns;
        credentialResult = credentialsFor(provider, resolvedValues, resolvedColumns);
        if (
          !credentialResult.credentials &&
          !explicitCredentialInput &&
          existingCredentials &&
          credentialsCompleteFor(provider, existingCredentials)
        ) {
          credentialResult = {
            credentials: existingCredentials,
            kind: credentialKindFor(provider, existingCredentials),
            message: null,
            domainInventory: singleExisting.domainInventory ?? [],
            missingOnly: false,
          };
        }
      } else {
        credentialResult = credentialsFor(provider, resolvedValues, resolvedColumns);
      }
      if (credentialResult && !credentialResult.credentials) {
        const message = credentialResult.message ?? "凭据不完整或格式不正确。";
        const allowForceSave =
          options.allowMissingCredentials === true &&
          reasons.length === 0 &&
          matches.length === 0 &&
          !singleExisting &&
          Boolean(identityKey) &&
          credentialResult.missingOnly;
        if (allowForceSave) {
          missingCredentials = true;
          missingCredentialsMessage = message;
        } else {
          reasons.push(message);
        }
      }
    }
    const action: AccountPasteAction = reasons.length > 0 ? "invalid" : "create";
    const forcedMessage = missingCredentials
      ? `${(missingCredentialsMessage ?? "缺少凭据。").replace(/。$/, "")}；已允许强制保存：仅写入配置 CSV 并创建未配置凭据的本地账号，补齐凭据前不能测试连接、同步或执行其他外部操作。`
      : null;
    rows.push({
      row: rowNumber,
      provider,
      account,
      label: explicitLabel || account,
      action,
      existingAccountId: null,
      targetFile: null,
      backupFile: null,
      message: reasons.length > 0 ? reasons.join(" ") : forcedMessage,
      credentials: credentialResult?.credentials ?? null,
      credentialKind: credentialResult?.kind ?? "token",
      domainInventory: credentialResult?.domainInventory ?? [],
      profile,
      profileOnly: false,
      labelChanged: false,
      identityKey,
      explicitCredentialFields,
      missingCredentials,
      rawValues: resolvedValues,
    });
  });

  // 有效行按身份分组：完整凭据行优先于缺少凭据的强制保存行；其余情况最后出现的有效行覆盖前面的有效行。
  const winnerByKey = new Map<string, PasteRowInternal>();
  for (const row of rows) {
    if (row.action === "invalid" || !row.identityKey) continue;
    const matches = liveByKey.get(row.identityKey) ?? [];
    const explicitLabel = cell(row.rawValues, labelColumn);
    row.label =
      explicitLabel || (matches.length === 1 ? (matches[0]?.label ?? row.account) : row.account);
    const currentWinner = winnerByKey.get(row.identityKey);
    if (currentWinner && !currentWinner.missingCredentials && row.missingCredentials) continue;
    winnerByKey.set(row.identityKey, row);
  }
  for (const row of rows) {
    if (row.action === "invalid" || !row.identityKey) continue;
    const winner = winnerByKey.get(row.identityKey);
    if (winner && winner.row !== row.row) {
      row.action = "deduped";
      row.message =
        row.missingCredentials && !winner.missingCredentials
          ? `与第 ${winner.row} 行重复，保留第 ${winner.row} 行的完整凭据。`
          : `与第 ${winner.row} 行重复，已由较新的第 ${winner.row} 行替代。`;
      row.existingAccountId = null;
      row.profileOnly = false;
      row.labelChanged = false;
    }
  }

  for (const row of rows) {
    if (row.action === "invalid" || row.action === "deduped") continue;
    if (!row.identityKey || !row.provider || !row.credentials) continue;
    const matches = liveByKey.get(row.identityKey) ?? [];
    if (matches.length > 1) {
      row.action = "invalid";
      row.message = "本地存在多个同身份 live 账号，请先处理重复账号。";
      row.existingAccountId = null;
      continue;
    }
    const live = matches[0];
    if (!live) {
      row.action = "create";
      row.existingAccountId = null;
      continue;
    }
    row.existingAccountId = live.id;
    const labelChanged = live.label !== row.label;
    const credentialsUnchanged =
      live.credentials != null &&
      credentialsEqual(
        row.provider,
        live.credentials,
        row.credentials,
        live.domainInventory ?? [],
        row.domainInventory,
      );
    const liveProfile = live.profile ?? profileFromColumns({});
    // 登录名/邮箱只差大小写时不写回，避免借由其他更新顺带改写本地资料。
    for (const key of ["loginName", "email"] as const) {
      const currentValue = normalizeProfileValue(liveProfile[key]);
      const nextValue = normalizeProfileValue(row.profile[key]);
      if (
        currentValue !== null &&
        nextValue !== null &&
        currentValue.toLowerCase() === nextValue.toLowerCase()
      ) {
        delete row.profile[key];
      }
    }
    const profileChanged = credentialsUnchanged && pasteProfileDiffers(liveProfile, row.profile);
    const unchanged = credentialsUnchanged && !profileChanged && !labelChanged;
    if (unchanged) {
      row.action = "unchanged";
      row.message = "配置与本地账号一致，无需应用。";
      row.profileOnly = false;
      row.labelChanged = false;
      continue;
    }
    row.action = "update";
    row.profileOnly = credentialsUnchanged && (profileChanged || labelChanged);
    row.labelChanged = credentialsUnchanged && labelChanged;
    if (row.profileOnly) {
      row.message = profileChanged
        ? "仅账号资料变化：应用后只更新资料并保留连接状态、同步时间与错误记录。"
        : "仅账号显示名变化：应用后只更新显示名并保留连接状态、同步时间与错误记录。";
    } else {
      row.message = "凭据有明确变化：应用时只更新明确填写的字段，其他字段保留本地值。";
    }
  }

  const errors: string[] = [];
  const resolvedTargets = new Map<
    ProviderId,
    TargetResolution & { targetFile: string; provider: ProviderId }
  >();
  const providersToResolve = new Set<ProviderId>();
  for (const row of rows) {
    if (row.provider && row.action !== "invalid") providersToResolve.add(row.provider);
  }
  for (const provider of providersToResolve) {
    const target = resolveAccountTarget(directory, directoryFiles, provider, now);
    if (target.error || !target.targetFile) {
      const message =
        target.error ?? `无法确定 ${PROVIDER_LABELS[provider]} 的写入目标文件，请先手动处理。`;
      errors.push(message);
      for (const row of rows) {
        if (row.provider !== provider || row.action === "invalid") continue;
        row.action = "invalid";
        row.message = row.message ? `${row.message} ${message}` : message;
        row.existingAccountId = null;
        row.profileOnly = false;
        row.labelChanged = false;
      }
      continue;
    }
    resolvedTargets.set(provider, { ...target, targetFile: target.targetFile, provider });
  }

  for (const row of rows) {
    if (!row.provider) continue;
    const target = resolvedTargets.get(row.provider);
    if (!target) continue;
    row.targetFile = target.targetFile;
    row.backupFile = target.targetExists ? target.backupFile : null;
  }

  const targets: PasteTargetInternal[] = [...resolvedTargets.values()]
    .map((target) => ({
      provider: target.provider,
      targetFile: target.targetFile,
      targetExists: target.targetExists,
      targetFileHash: target.targetFileHash,
      backupFile: target.targetExists ? target.backupFile : null,
      pendingRows: rows.filter(
        (row) =>
          row.provider === target.provider &&
          row.targetFile === target.targetFile &&
          (row.action === "create" || row.action === "update"),
      ).length,
    }))
    .sort((left, right) => left.targetFile.localeCompare(right.targetFile));

  return {
    directory,
    columns: headers,
    rows,
    targets,
    errors,
    summary: summarize(rows),
  };
}

function publicValidation(analysis: PasteAnalysis): AccountPasteValidation {
  return {
    directory: analysis.directory,
    valid: analysis.errors.length === 0,
    columns: analysis.columns,
    rows: analysis.rows.map(toPublicRow),
    targets: analysis.targets.map(toPublicTarget),
    summary: analysis.summary,
    errors: analysis.errors,
  };
}

function loadExistingAccounts(database: AppDatabase, config: AppConfig): ExistingImportAccount[] {
  return existingImportAccountsFromRows(listAccountRows(database), config.masterKey);
}

export function validateAccountPaste(
  directory: string,
  table: AccountPasteTable,
  existingAccounts: readonly ExistingImportAccount[],
  now = new Date(),
  options: AccountPasteAnalysisOptions = {},
): AccountPasteValidation {
  return publicValidation(analyzePaste(directory, table, existingAccounts, now, options));
}

function mapPasteHeadersToTarget(
  pasteHeaders: readonly string[],
  targetHeaders: readonly string[],
): Array<number | null> {
  const targetKeys = targetHeaders.map((header) => normalize(header));
  const used = new Set<number>();
  const mapping = pasteHeaders.map<number | null>(() => null);
  pasteHeaders.forEach((header, pasteIndex) => {
    const key = normalize(header);
    if (!key) return;
    const targetIndex = targetKeys.findIndex((item, index) => !used.has(index) && item === key);
    if (targetIndex >= 0) {
      mapping[pasteIndex] = targetIndex;
      used.add(targetIndex);
    }
  });
  pasteHeaders.forEach((header, pasteIndex) => {
    if (mapping[pasteIndex] !== null) return;
    const aliases = PASTE_HEADER_ALIASES[normalize(header)];
    if (!aliases) return;
    for (const alias of aliases) {
      const targetIndex = targetKeys.findIndex((item, index) => !used.has(index) && item === alias);
      if (targetIndex >= 0) {
        mapping[pasteIndex] = targetIndex;
        used.add(targetIndex);
        break;
      }
    }
  });
  return mapping;
}

function finalHeaderForExisting(
  pasteHeaders: readonly string[],
  existingHeader: readonly string[],
): { finalHeader: string[]; mapping: Array<number | null> } {
  const finalHeader = [...existingHeader];
  const mapping = mapPasteHeadersToTarget(pasteHeaders, existingHeader);
  pasteHeaders.forEach((header, pasteIndex) => {
    if (mapping[pasteIndex] !== null) return;
    mapping[pasteIndex] = finalHeader.length;
    finalHeader.push(header);
  });
  return { finalHeader, mapping };
}

function replacementValues(
  finalHeader: readonly string[],
  mapping: ReadonlyArray<number | null>,
  pasteHeaders: readonly string[],
  row: PasteRowInternal,
  existingValues?: readonly string[],
): string[] {
  const values = new Array<string>(finalHeader.length).fill("");
  pasteHeaders.forEach((_, pasteIndex) => {
    const targetIndex = mapping[pasteIndex];
    if (targetIndex === null || targetIndex === undefined) return;
    values[targetIndex] = (row.rawValues[pasteIndex] ?? "").trim();
  });
  // 更新行只覆盖明确填写（非空）的字段；未提供、未映射或留空的列保留旧值。
  // 与最终凭据方式冲突的旧凭据列除外（如 OpenProvider 从密码改为 Token 时清空旧密码列）。
  if (row.action === "update" && existingValues && row.provider) {
    const credentialKeys = providerCredentialColumnKeys(row.provider);
    const allowedKeys = credentialColumnKeysFor(row.provider, row.credentialKind);
    const tokenAlternatives = providerUsesTokenAlternatives(row.provider);
    const explicit = row.explicitCredentialFields;
    const conflicts = (key: string) => {
      if (credentialKeys.has(key) && !allowedKeys.has(key)) return true;
      if (!tokenAlternatives) return false;
      if (key === API_KEY_COLUMN_KEY && explicit.has("api_token") && !explicit.has("api_key")) {
        return true;
      }
      if (key === API_TOKEN_COLUMN_KEY && explicit.has("api_key") && !explicit.has("api_token")) {
        return true;
      }
      return false;
    };
    finalHeader.forEach((header, targetIndex) => {
      if (values[targetIndex] !== "") return;
      if (conflicts(normalize(header))) return;
      values[targetIndex] = (existingValues[targetIndex] ?? "").trim();
    });
  }
  const finalColumns = buildColumns([...finalHeader]);
  const labelIndex = column(finalColumns, "label", "account_label");
  if (labelIndex >= 0) {
    const pasteColumns = buildColumns([...pasteHeaders]);
    const pasteLabelIndex = column(pasteColumns, "label", "account_label");
    const explicitLabel = pasteLabelIndex >= 0 ? (row.rawValues[pasteLabelIndex] ?? "").trim() : "";
    if (!explicitLabel) values[labelIndex] = row.label;
  }
  return values;
}

function mergeExistingCsv(
  originalText: string,
  pasteHeaders: readonly string[],
  selectedRows: readonly PasteRowInternal[],
  provider: ProviderId,
): string {
  const records = parseCsvRecords(originalText);
  const headerRecord = records[0];
  if (!headerRecord || headerRecord.values.length === 0) {
    throw new AccountImportError("CONFIG_INVALID", "目标 CSV 表头为空，无法合并写入。");
  }
  const existingHeader = headerRecord.values;
  const existingColumns = buildColumns(existingHeader);
  const { finalHeader, mapping } = finalHeaderForExisting(pasteHeaders, existingHeader);
  const selectedByIdentity = new Map<string, PasteRowInternal>();
  for (const row of selectedRows) {
    if (row.identityKey) selectedByIdentity.set(row.identityKey, row);
  }

  const newline = originalText.includes("\r\n") ? "\r\n" : "\n";
  const rawHeader = originalText.slice(headerRecord.start, headerRecord.end);
  const headerEnding = /\r?\n$/.exec(rawHeader)?.[0] ?? "";
  const headerChanged = finalHeader.length !== existingHeader.length;
  const bom = originalText.startsWith("\uFEFF") ? "\uFEFF" : "";
  const pieces: string[] = [
    bom + (headerChanged ? serializeCsvRecord(finalHeader) + headerEnding : rawHeader),
  ];
  let cursor = headerRecord.end;
  const emitted = new Set<string>();
  const existingIdentities = new Set<string>();

  for (let index = 1; index < records.length; index += 1) {
    const record = records[index];
    if (!record) continue;
    pieces.push(originalText.slice(cursor, record.start));
    const raw = originalText.slice(record.start, record.end);
    const account = accountFrom(record.values, existingColumns);
    const identity = account ? accountIdentityKey(provider, account) : null;
    if (identity) existingIdentities.add(identity);
    const selected = identity ? selectedByIdentity.get(identity) : undefined;
    if (!selected) {
      pieces.push(raw);
    } else if (!emitted.has(identity as string)) {
      const ending = /\r?\n$/.exec(raw)?.[0] ?? "";
      const values = replacementValues(finalHeader, mapping, pasteHeaders, selected, record.values);
      pieces.push(serializeCsvRecord(values) + ending);
      emitted.add(identity as string);
    }
    cursor = record.end;
  }
  pieces.push(originalText.slice(cursor));

  let merged = pieces.join("");
  const newRows = selectedRows
    .filter((row) => !row.identityKey || !existingIdentities.has(row.identityKey))
    .sort((left, right) => left.row - right.row);
  if (newRows.length > 0) {
    const serialized = newRows.map((row) =>
      serializeCsvRecord(replacementValues(finalHeader, mapping, pasteHeaders, row)),
    );
    if (merged.endsWith("\n")) {
      merged += serialized.map((row) => `${row}${newline}`).join("");
    } else if (merged.length === 0) {
      merged = `${serialized.join(newline)}${newline}`;
    } else {
      merged += `${newline}${serialized.join(newline)}`;
    }
  }
  return merged;
}

function newTargetCsv(
  pasteHeaders: readonly string[],
  selectedRows: readonly PasteRowInternal[],
): string {
  const mapping = pasteHeaders.map((_, index) => index);
  const lines = [
    serializeCsvRecord([...pasteHeaders]),
    ...selectedRows
      .slice()
      .sort((left, right) => left.row - right.row)
      .map((row) =>
        serializeCsvRecord(replacementValues(pasteHeaders, mapping, pasteHeaders, row)),
      ),
  ];
  return `${lines.join("\n")}\n`;
}

interface AppliedPasteFile {
  provider: ProviderId;
  targetFile: string;
  targetPath: string;
  existed: boolean;
  backupFile: string | null;
  backupPath: string | null;
  mode: number | undefined;
  rows: PasteRowInternal[];
}

function rollbackPasteFiles(
  records: readonly AppliedPasteFile[],
  logger?: AccountPasteLogger,
): void {
  for (const record of [...records].reverse()) {
    try {
      if (record.existed) {
        if (!record.backupPath) throw new Error("缺少本批备份路径。");
        const backupBytes = fs.readFileSync(record.backupPath);
        writeTargetBytesAtomic(record.targetPath, backupBytes, record.mode, false);
        try {
          fs.rmSync(record.backupPath, { force: true });
        } catch {
          /* 恢复成功后的备份清理失败不影响回滚结果 */
        }
      } else {
        fs.rmSync(record.targetPath, { force: true });
        if (fs.existsSync(record.targetPath)) throw new Error("新建目标文件仍然存在。");
      }
    } catch (error) {
      logger?.error(
        {
          targetFile: record.targetFile,
          backupFile: record.backupFile,
          error: error instanceof Error ? error.message : String(error),
        },
        "Account paste rollback failed",
      );
    }
  }
}

function configChanged(
  message = "配置目录中的目标文件已变化，请重新校验后再应用。",
): AccountImportError {
  return new AccountImportError("CONFIG_CHANGED", message);
}

function toParsedRow(row: PasteRowInternal, targetFile: string): ParsedImportRow {
  const forcedMissingCredentials =
    row.action === "create" && row.missingCredentials && row.credentials === null;
  if (
    !row.provider ||
    (!row.credentials && !forcedMissingCredentials) ||
    (row.action !== "create" && row.action !== "update")
  ) {
    throw new AccountImportError(
      "IMPORT_ROW_NOT_IMPORTABLE",
      `第 ${row.row} 行不可应用：${row.message ?? "请重新校验后选择可应用行。"}`,
    );
  }
  const parsed: ParsedImportRow = {
    file: targetFile,
    fileHash: "",
    row: row.row,
    provider: row.provider,
    label: row.label,
    action: row.action,
    existingAccountId: row.existingAccountId,
    renamedFrom: null,
    hasCredentials: !row.missingCredentials,
    missingCredentials: row.missingCredentials,
    credentialKind: row.credentialKind,
    message: row.message,
    credentials: row.credentials,
    domainInventory: row.domainInventory,
    profile: row.profile,
    profileOnly: row.profileOnly,
    labelChanged: row.labelChanged,
  };
  return parsed;
}

export function applyAccountPaste(
  database: AppDatabase,
  config: AppConfig,
  directory: string,
  request: AccountPasteApplyRequest,
  logger?: AccountPasteLogger,
): AccountPasteApplyResult {
  const existingAccounts = loadExistingAccounts(database, config);
  const analysis = analyzePaste(directory, request.table, existingAccounts, new Date(), {
    allowMissingCredentials: request.allowMissingCredentials === true,
  });
  if (analysis.errors.length > 0 && analysis.rows.length === 0) {
    throw new AccountImportError("CONFIG_INVALID", analysis.errors[0] ?? "粘贴表无法解析。");
  }
  const selectedSet = new Set(request.selectedRows);
  if (selectedSet.size !== request.selectedRows.length) {
    throw new AccountImportError("VALIDATION_ERROR", "selectedRows 不能重复。");
  }
  const rowsByNumber = new Map(analysis.rows.map((row) => [row.row, row]));
  const selectedRows: PasteRowInternal[] = [];
  for (const rowNumber of request.selectedRows) {
    const row = rowsByNumber.get(rowNumber);
    if (!row) {
      throw new AccountImportError(
        "IMPORT_ROW_NOT_IMPORTABLE",
        `粘贴表中没有第 ${rowNumber} 行，请重新校验后再应用。`,
      );
    }
    if (row.action !== "create" && row.action !== "update") {
      throw new AccountImportError(
        "IMPORT_ROW_NOT_IMPORTABLE",
        `第 ${rowNumber} 行不可应用：${row.message ?? "请选择新建或更新行。"}`,
      );
    }
    if (!row.targetFile) throw configChanged();
    selectedRows.push(row);
  }

  const selectedTargets = new Map<string, PasteTargetInternal>();
  for (const row of selectedRows) {
    const target = analysis.targets.find((item) => item.targetFile === row.targetFile);
    if (!target) throw configChanged();
    selectedTargets.set(target.targetFile, target);
  }
  const expected = new Map<string, string | null>();
  for (const item of request.expectedTargets) {
    if (expected.has(item.file)) throw configChanged();
    expected.set(item.file, item.fileHash);
  }
  if (expected.size !== selectedTargets.size) throw configChanged();
  for (const [file, target] of selectedTargets) {
    if (!expected.has(file) || expected.get(file) !== target.targetFileHash) {
      throw configChanged();
    }
  }

  const grouped = new Map<string, PasteRowInternal[]>();
  for (const row of selectedRows) {
    if (!row.targetFile) throw configChanged();
    const list = grouped.get(row.targetFile) ?? [];
    list.push(row);
    grouped.set(row.targetFile, list);
  }

  const now = new Date();
  const preparedFiles: Array<{
    target: PasteTargetInternal;
    targetPath: string;
    existed: boolean;
    nextBytes: Buffer;
    mode: number | undefined;
    rows: PasteRowInternal[];
  }> = [];
  for (const [targetFile, rows] of [...grouped.entries()].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const target = selectedTargets.get(targetFile);
    if (!target) throw configChanged();
    const targetPath = path.join(directory, targetFile);
    if (target.targetExists) {
      let stats: fs.Stats;
      let originalText: string;
      try {
        stats = fs.statSync(targetPath);
        if (!stats.isFile()) throw configChanged();
        originalText = fs.readFileSync(targetPath, "utf8");
      } catch (error) {
        if (error instanceof AccountImportError) throw error;
        if ((error as NodeJS.ErrnoException).code === "ENOENT") throw configChanged();
        throw new AccountImportError(
          "CONFIG_WRITE_FAILED",
          `无法读取配置文件 ${targetFile}：${error instanceof Error ? error.message : "未知错误"}`,
        );
      }
      if (fileHash(originalText) !== target.targetFileHash) throw configChanged();
      const nextText = mergeExistingCsv(originalText, analysis.columns, rows, target.provider);
      preparedFiles.push({
        target,
        targetPath,
        existed: true,
        nextBytes: Buffer.from(nextText, "utf8"),
        mode: stats.mode,
        rows,
      });
    } else {
      if (fs.existsSync(targetPath)) throw configChanged();
      const nextText = newTargetCsv(analysis.columns, rows);
      preparedFiles.push({
        target,
        targetPath,
        existed: false,
        nextBytes: Buffer.from(nextText, "utf8"),
        mode: undefined,
        rows,
      });
    }
  }

  const appliedFiles: AppliedPasteFile[] = [];
  try {
    for (const prepared of preparedFiles) {
      const { target, targetPath } = prepared;
      if (prepared.existed) {
        let originalBytes: Buffer;
        let mode: number | undefined;
        try {
          const stats = fs.statSync(targetPath);
          mode = stats.mode;
          originalBytes = fs.readFileSync(targetPath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") throw configChanged();
          throw new AccountImportError(
            "CONFIG_WRITE_FAILED",
            `无法读取配置文件 ${target.targetFile}：${error instanceof Error ? error.message : "未知错误"}`,
          );
        }
        if (fileHash(originalBytes.toString("utf8")) !== target.targetFileHash) {
          throw configChanged();
        }
        const backup = createBackupFile(directory, target.targetFile, originalBytes, mode, now);
        try {
          writeTargetBytesAtomic(targetPath, prepared.nextBytes, mode, false);
        } catch (error) {
          try {
            fs.rmSync(backup.backupPath, { force: true });
          } catch {
            /* 备份清理失败不覆盖原始错误 */
          }
          throw error;
        }
        appliedFiles.push({
          provider: target.provider,
          targetFile: target.targetFile,
          targetPath,
          existed: true,
          backupFile: backup.backupFile,
          backupPath: backup.backupPath,
          mode,
          rows: prepared.rows,
        });
      } else {
        if (fs.existsSync(targetPath)) throw configChanged();
        writeTargetBytesAtomic(targetPath, prepared.nextBytes, undefined, true);
        appliedFiles.push({
          provider: target.provider,
          targetFile: target.targetFile,
          targetPath,
          existed: false,
          backupFile: null,
          backupPath: null,
          mode: undefined,
          rows: prepared.rows,
        });
      }
    }
  } catch (error) {
    rollbackPasteFiles(appliedFiles, logger);
    if (error instanceof AccountImportError) throw error;
    throw new AccountImportError(
      "CONFIG_WRITE_FAILED",
      `无法写入配置文件：${error instanceof Error ? error.message : "未知错误"}`,
    );
  }

  try {
    database.sqlite.transaction(() => {
      for (const row of selectedRows) {
        applyParsedImportRow(database, config, toParsedRow(row, row.targetFile ?? ""));
      }
    })();
  } catch (error) {
    rollbackPasteFiles(appliedFiles, logger);
    if (error instanceof AccountImportError || error instanceof HttpError) throw error;
    throw new AccountImportError("CONFIG_WRITE_FAILED", "写入本地账号失败，已回滚配置变更。");
  }

  const files = appliedFiles.map((record) => ({
    provider: record.provider,
    targetFile: record.targetFile,
    backupFile: record.backupFile,
    rows: record.rows.length,
    created: record.rows.filter((row) => row.action === "create").length,
    updated: record.rows.filter((row) => row.action === "update").length,
  }));
  const created = files.reduce((sum, file) => sum + file.created, 0);
  const updated = files.reduce((sum, file) => sum + file.updated, 0);
  return {
    applied: { files, created, updated },
    list: buildImportList(database, config, directory),
  };
}
