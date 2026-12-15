import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  type AccountImportAction,
  type AccountImportCredentialKind,
  type AccountImportFile,
  type AccountImportPreview,
  type AccountImportRow,
  type AccountMode,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import type { Credentials } from "../security/credentials.js";
import { parseCsv } from "./csv.js";

export interface ExistingImportAccount {
  id: string;
  providerId: string;
  kind: string;
  label: string;
  mode: string;
}

export interface ParsedImportRow extends AccountImportRow {
  credentials: Credentials | null;
  modeExplicit: boolean;
}

export interface ParsedImportFile {
  name: string;
  provider: ProviderId | null;
  rows: ParsedImportRow[];
  preview: AccountImportPreview;
  error: string | null;
}

export class AccountImportError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AccountImportError";
  }
}

type Columns = Record<string, number>;

const SUPPORTED_PROVIDERS = new Set<ProviderId>(["spaceship", "hostinger", "openprovider"]);
const PROVIDER_ALIASES = new Map<string, ProviderId>([
  ["spaceship", "spaceship"],
  ["hostinger", "hostinger"],
  ["hostiginer", "hostinger"],
  ["hosting", "hostinger"],
  ["openprovider", "openprovider"],
  ["openprov", "openprovider"],
]);
const OPENPROVIDER_HOSTS = new Set(["api.openprovider.eu", "api.sandbox.openprovider.nl"]);
const DEFAULT_OPENPROVIDER_BASE = "https://api.openprovider.eu/v1";

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function providerFrom(value: string | undefined): ProviderId | null {
  if (!value) return null;
  return PROVIDER_ALIASES.get(normalize(value)) ?? null;
}

function buildColumns(header: string[]): Columns {
  const columns: Columns = {};
  header.forEach((value, index) => {
    const key = normalize(value);
    if (key && columns[key] === undefined) columns[key] = index;
  });
  return columns;
}

function column(columns: Columns, ...names: string[]): number {
  for (const name of names) {
    const index = columns[normalize(name)];
    if (index !== undefined) return index;
  }
  return -1;
}

function cell(values: string[], index: number): string {
  return index >= 0 ? (values[index] ?? "").trim() : "";
}

function parseMode(value: string): { mode: AccountMode; explicit: boolean } {
  // 未显式填写 mode 时默认开放写权限；需要只读时在 CSV 中写 read_only。
  if (!value.trim()) return { mode: "read_write", explicit: false };
  const key = normalize(value);
  const write = key === "readwrite" || key === "write" || key === "rw";
  return { mode: write ? "read_write" : "read_only", explicit: true };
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

interface CredentialResult {
  credentials: Credentials | null;
  kind: AccountImportCredentialKind;
  message: string | null;
}

function credentialsFor(
  provider: ProviderId,
  values: string[],
  columns: Columns,
): CredentialResult {
  if (provider === "spaceship") {
    const apiKey = cell(values, column(columns, "api_key", "apikey", "key"));
    const apiSecret = cell(values, column(columns, "api_secret", "apisecret", "secret"));
    if (!apiKey || !apiSecret) {
      return { credentials: null, kind: "key-secret", message: "缺少 api_key 或 api_secret。" };
    }
    return { credentials: { apiKey, apiSecret }, kind: "key-secret", message: null };
  }

  if (provider === "hostinger") {
    const token =
      cell(values, column(columns, "api_token", "apitoken", "token", "access_token")) ||
      cell(values, column(columns, "api_key", "apikey", "key"));
    if (!token) {
      return { credentials: null, kind: "token", message: "缺少 api_token 或 token。" };
    }
    return { credentials: { apiKey: token, apiSecret: "" }, kind: "token", message: null };
  }

  const username =
    cell(values, column(columns, "account", "username", "user", "email", "login")) ||
    cell(values, column(columns, "label", "account_label"));
  const password = cell(values, column(columns, "password", "pass"));
  const token = cell(values, column(columns, "api_token", "apitoken", "token", "access_token"));
  const endpoint = openProviderBase(cell(values, column(columns, "endpoint", "login_url", "url")));
  if (endpoint.error) {
    return {
      credentials: null,
      kind: password ? "username-password" : "token",
      message: endpoint.error,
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
    };
  }
  return {
    credentials: null,
    kind: "username-password",
    message: "缺少 OpenProvider 用户名/密码或 API Token。",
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

function resolveLabel(
  provider: ProviderId,
  values: string[],
  columns: Columns,
  rowsForProvider: number,
  liveForProvider: ExistingImportAccount[],
  fallbackIndex: number,
): string {
  const explicit = cell(values, column(columns, "label", "account_label"));
  if (explicit) return explicit;
  const singleLive = liveForProvider[0];
  if (rowsForProvider === 1 && liveForProvider.length === 1 && singleLive) {
    return singleLive.label;
  }
  const account = cell(values, column(columns, "account", "username", "email", "login"));
  return account || `${PROVIDER_LABELS[provider]} 账号 ${fallbackIndex}`;
}

function resolveTarget(
  provider: ProviderId,
  label: string,
  existingAccounts: ExistingImportAccount[],
  seenLabels: Set<string>,
): { action: AccountImportAction; existingAccountId: string | null; message: string | null } {
  if (!label.trim())
    return { action: "conflict", existingAccountId: null, message: "账号标签为空。" };
  if (label.length > 80) {
    return { action: "conflict", existingAccountId: null, message: "账号标签超过 80 字符。" };
  }
  if (seenLabels.has(label)) {
    return {
      action: "conflict",
      existingAccountId: null,
      message: "同一批导入中标签重复，请保留第一行或增加 label 列。",
    };
  }
  seenLabels.add(label);

  const sameLabel = existingAccounts.filter((account) => account.label === label);
  const live = sameLabel.find((account) => account.kind === "live");
  const mock = sameLabel.find((account) => account.kind === "mock");
  if (live && live.providerId !== provider) {
    return {
      action: "conflict",
      existingAccountId: live.id,
      message: `同名账号属于 ${PROVIDER_LABELS[live.providerId as ProviderId] ?? live.providerId}。`,
    };
  }
  if (live) {
    return { action: "update", existingAccountId: live.id, message: null };
  }
  if (mock) {
    return {
      action: "conflict",
      existingAccountId: mock.id,
      message: "同名 Mock 账号存在，请先删除或改用其他标签。",
    };
  }
  return { action: "create", existingAccountId: null, message: null };
}

function fileHash(text: string): string {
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
  seenLabels: Set<string>,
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
    };
  }
  const hash = fileHash(text);
  const rows = parseCsv(text);
  const header = rows[0] ?? [];
  const dataRows = rows.slice(1);
  const preview = buildPreview(header, dataRows);
  if (rows.length < 2) {
    return { name, provider: null, rows: [], preview, error: "CSV 没有数据行。" };
  }
  const columns = buildColumns(header);
  const defaultProvider = providerFrom(name.replace(/\.[^.]+$/, ""));

  const prepared: Array<{
    values: string[];
    rowNumber: number;
    provider: ProviderId;
    credentials: CredentialResult;
    mode: { mode: AccountMode; explicit: boolean };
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
          "无法识别注册商；请把文件名改为 spaceship/hostinger/openprovider，或增加 provider 列。",
      };
    }
    prepared.push({
      values,
      rowNumber: index + 1,
      provider,
      credentials: credentialsFor(provider, values, columns),
      mode: parseMode(cell(values, column(columns, "mode", "access", "write_mode"))),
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
    const label = resolveLabel(
      item.provider,
      item.values,
      columns,
      providerCounts.get(item.provider) ?? 1,
      liveForProvider,
      index + 1,
    );
    const target = resolveTarget(item.provider, label, existingAccounts, seenLabels);
    const live = target.existingAccountId
      ? existingAccounts.find((account) => account.id === target.existingAccountId)
      : null;
    const explicitMode = item.mode.mode;
    const mode = item.mode.explicit
      ? explicitMode
      : live
        ? (live.mode as AccountMode)
        : "read_write";
    const missing = item.credentials.credentials === null;
    const action = missing ? "missing" : target.action;
    const messages = [target.message, missing ? item.credentials.message : null].filter(
      (message): message is string => Boolean(message),
    );

    publicRows.push({
      file: name,
      fileHash: hash,
      row: item.rowNumber,
      provider: item.provider,
      label,
      mode,
      action,
      existingAccountId: target.existingAccountId,
      hasCredentials: !missing,
      credentialKind: item.credentials.kind,
      message: messages.length > 0 ? messages.join(" ") : null,
      credentials: item.credentials.credentials,
      modeExplicit: item.mode.explicit,
    });
  }

  return { name, provider, rows: publicRows, preview, error: null };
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

  const seenLabels = new Set<string>();
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".csv"))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => parseFile(directory, name, existingAccounts, seenLabels));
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
    provider: file.provider,
    error: file.error,
    preview: file.preview,
    rows: file.rows.map((row) => {
      const { credentials: _credentials, modeExplicit: _modeExplicit, ...publicRow } = row;
      return publicRow;
    }),
  };
}
