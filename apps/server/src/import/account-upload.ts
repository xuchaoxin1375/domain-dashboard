import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  ACCOUNT_IMPORT_UPLOAD_LIMITS,
  type AccountImportUpload,
  type AccountImportUploadAppliedFile,
  type AccountImportUploadApplyRequest,
  type AccountImportUploadError,
  type AccountImportUploadFileResult,
  type AccountImportUploadValidation,
  normalizeAccountIdentifier,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { unzipSync } from "fflate";
import {
  AccountImportError,
  accountFrom,
  buildColumns,
  cell,
  column,
  credentialsFor,
  fileHash,
  isSupportedImportProvider,
  normalize,
  providerFrom,
  readImportDirectory,
  resolveLabel,
} from "./account-directory.js";
import { parseCsvRecords } from "./csv.js";

const LIMITS = ACCOUNT_IMPORT_UPLOAD_LIMITS;
const PROVIDER_FILE_NAMES: Record<string, string> = {
  spaceship: "spaceship.csv",
  hostinger: "hostinger.csv",
  openprovider: "openprovider.csv",
  namesilo: "namesilo.csv",
  wix: "wix.csv",
  ultahost: "ultahost.csv",
  dynadot: "dynadot.csv",
};

export interface AccountUploadLogger {
  error(details: Record<string, unknown>, message: string): void;
}

interface NormalizedCsvUpload {
  sourceName: string;
  baseName: string;
  bytes: Buffer;
}

interface ValidatedUpload {
  sourceName: string;
  baseName: string;
  bytes: Buffer;
  provider: ProviderId | null;
  rowCount: number;
  columns: string[];
  errors: AccountImportUploadError[];
  contentValid: boolean;
  valid: boolean;
  targetFile: string | null;
  targetExists: boolean;
  targetFileHash: string | null;
  backupFile: string | null;
}

interface RowErrorAccumulator {
  stored: AccountImportUploadError[];
  total: number;
  add(row: number, message: string): void;
}

interface ZipCsvEntry {
  rawName: string;
  sourceName: string;
  baseName: string;
  method: number;
  uncompressedSize: number;
}

export interface TargetResolution {
  targetFile: string | null;
  targetExists: boolean;
  targetFileHash: string | null;
  backupFile: string | null;
  error: string | null;
}

interface AnalysisResult {
  directory: string;
  files: ValidatedUpload[];
  validation: AccountImportUploadValidation;
}

interface AppliedRecord {
  sourceName: string;
  provider: ProviderId;
  targetFile: string;
  targetPath: string;
  existed: boolean;
  backupFile: string | null;
  backupPath: string | null;
  mode: number | undefined;
  rowCount: number;
}

function configInvalid(message: string): AccountImportError {
  return new AccountImportError("CONFIG_INVALID", message);
}

function configChanged(
  message = "配置目录中的目标文件已变化，请重新校验后再导入。",
): AccountImportError {
  return new AccountImportError("CONFIG_CHANGED", message);
}

function normalizeEntryName(raw: string): { sourceName: string; baseName: string } | null {
  const slashName = raw.replace(/\\/g, "/");
  if (slashName.includes("\0")) throw configInvalid("文件名包含非法字符。");
  if (slashName.startsWith("/") || /^[A-Za-z]:/.test(slashName)) {
    throw configInvalid(`不支持绝对路径：${raw}`);
  }
  const rawSegments = slashName.split("/");
  if (rawSegments.some((segment) => segment === "..")) {
    throw configInvalid(`文件名包含不安全的上级路径：${raw}`);
  }
  const segments = rawSegments.filter((segment) => segment !== "" && segment !== ".");
  if (segments.length === 0 || slashName.endsWith("/")) return null;
  const baseName = segments.at(-1);
  if (!baseName) return null;
  return { sourceName: segments.join("/"), baseName };
}

function normalizeUploadName(raw: string): { sourceName: string; baseName: string } {
  const named = normalizeEntryName(raw);
  if (!named) throw configInvalid("上传文件名不能为空或为目录。");
  return named;
}

function decodeBase64Upload(value: string, sourceName: string): Buffer {
  const compact = value.replace(/\s+/g, "");
  if (
    compact.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(compact) ||
    (compact.includes("=") && !/={1,2}$/.test(compact))
  ) {
    throw configInvalid(`文件 ${sourceName} 的 Base64 内容无效。`);
  }
  const bytes = Buffer.from(compact, "base64");
  if (bytes.toString("base64") !== compact) {
    throw configInvalid(`文件 ${sourceName} 的 Base64 内容无效。`);
  }
  return bytes;
}

function filenameProviderOf(fileName: string): ProviderId | null {
  const base = path.posix.basename(fileName.replace(/\\/g, "/"));
  const stem = base.replace(/\.[^.]+$/, "");
  const provider = providerFrom(stem);
  return isSupportedImportProvider(provider) ? provider : null;
}

export function localDateStamp(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function backupFileNameFor(targetFile: string, date = new Date(), sequence = 1): string {
  const stamp = localDateStamp(date);
  return sequence <= 1 ? `${targetFile}.${stamp}.bak` : `${targetFile}.${stamp}-${sequence}.bak`;
}

function predictBackupFile(directory: string, targetFile: string, date: Date): string {
  for (let sequence = 1; sequence <= 100_000; sequence += 1) {
    const candidate = backupFileNameFor(targetFile, date, sequence);
    if (!fs.existsSync(path.join(directory, candidate))) return candidate;
  }
  throw new AccountImportError(
    "CONFIG_WRITE_FAILED",
    `无法为 ${targetFile} 预测可用的备份文件名。`,
  );
}

function parseZipEntryName(rawName: string): { sourceName: string; baseName: string } | null {
  return normalizeEntryName(rawName);
}

function expandZipUpload(buffer: Buffer, archiveName: string): NormalizedCsvUpload[] {
  if (buffer.length < 22) {
    throw configInvalid(`ZIP 压缩包 ${archiveName} 损坏或不是有效的 ZIP。`);
  }

  const minimumEocd = Math.max(0, buffer.length - 22 - 0xffff);
  let eocd = -1;
  for (let index = buffer.length - 22; index >= minimumEocd; index -= 1) {
    if (buffer.readUInt32LE(index) !== 0x06054b50) continue;
    const commentLength = buffer.readUInt16LE(index + 20);
    if (index + 22 + commentLength === buffer.length) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) {
    throw configInvalid(`ZIP 压缩包 ${archiveName} 损坏：未找到中央目录。`);
  }
  if (eocd >= 20 && buffer.readUInt32LE(eocd - 20) === 0x07064b50) {
    throw configInvalid("不支持 ZIP64 压缩包。");
  }

  const diskNumber = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocd + 8);
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (
    diskNumber === 0xffff ||
    centralDisk === 0xffff ||
    entriesOnDisk === 0xffff ||
    totalEntries === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff
  ) {
    throw configInvalid("不支持 ZIP64 压缩包。");
  }
  if (diskNumber !== 0 || centralDisk !== 0) {
    throw configInvalid("不支持分卷 ZIP 压缩包。");
  }
  if (entriesOnDisk !== totalEntries) {
    throw configInvalid(`ZIP 压缩包 ${archiveName} 损坏：分卷条目计数不一致。`);
  }
  if (totalEntries > LIMITS.maxZipEntries) {
    throw configInvalid(`ZIP 压缩包条目过多（最多 ${LIMITS.maxZipEntries} 个）。`);
  }
  if (centralOffset + centralSize > eocd) {
    throw configInvalid(`ZIP 压缩包 ${archiveName} 损坏：中央目录越界。`);
  }

  const seenRawNames = new Set<string>();
  const csvEntries: ZipCsvEntry[] = [];
  let totalUncompressed = 0;
  let offset = centralOffset;

  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw configInvalid(`ZIP 压缩包 ${archiveName} 损坏：中央目录记录无效。`);
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const diskStart = buffer.readUInt16LE(offset + 34);
    const externalAttributes = buffer.readUInt32LE(offset + 38);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const headerEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (headerEnd > buffer.length) {
      throw configInvalid(`ZIP 压缩包 ${archiveName} 损坏：中央目录记录越界。`);
    }

    const extraStart = offset + 46 + nameLength;
    const extraEnd = extraStart + extraLength;
    let extraOffset = extraStart;
    while (extraOffset + 4 <= extraEnd) {
      const headerId = buffer.readUInt16LE(extraOffset);
      const dataSize = buffer.readUInt16LE(extraOffset + 2);
      if (extraOffset + 4 + dataSize > extraEnd) break;
      if (headerId === 0x0001) throw configInvalid("不支持 ZIP64 压缩包。");
      extraOffset += 4 + dataSize;
    }

    if ((flags & (0x0001 | 0x0040 | 0x2000)) !== 0) {
      throw configInvalid(`不支持加密的 ZIP 压缩包：${archiveName}。`);
    }
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff ||
      diskStart === 0xffff
    ) {
      throw configInvalid("不支持 ZIP64 压缩包。");
    }
    if (diskStart !== 0) {
      throw configInvalid("不支持分卷 ZIP 压缩包。");
    }

    const rawName = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (seenRawNames.has(rawName)) {
      throw configInvalid(`ZIP 压缩包包含重复条目：${rawName}。`);
    }
    seenRawNames.add(rawName);

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > LIMITS.maxZipUncompressedBytes) {
      throw configInvalid("ZIP 压缩包解压后总大小超过限制。");
    }

    const slashName = rawName.replace(/\\/g, "/");
    const isDirectory = slashName.endsWith("/") || (externalAttributes & 0x10) !== 0;
    const normalized = parseZipEntryName(rawName);
    if (!isDirectory && normalized) {
      const segmentsLower = normalized.sourceName
        .split("/")
        .map((segment) => segment.toLowerCase());
      const ignored = segmentsLower.includes("__macosx") || normalized.baseName.startsWith("._");
      if (!ignored && normalized.baseName.toLowerCase().endsWith(".csv")) {
        if (method !== 0 && method !== 8) {
          throw configInvalid(
            `ZIP 中的 CSV 条目 ${normalized.sourceName} 使用了不支持的压缩方式。`,
          );
        }
        if (uncompressedSize > LIMITS.maxCsvBytes) {
          throw configInvalid(`ZIP 中的 CSV 文件 ${normalized.sourceName} 超过 1 MiB 限制。`);
        }
        csvEntries.push({
          rawName,
          sourceName: normalized.sourceName,
          baseName: normalized.baseName,
          method,
          uncompressedSize,
        });
      }
    }

    offset = headerEnd;
  }

  if (csvEntries.length === 0) {
    throw configInvalid(`ZIP 压缩包 ${archiveName} 中没有可导入的 CSV 文件。`);
  }
  if (csvEntries.length > LIMITS.maxFiles) {
    throw configInvalid(`单批最多上传 ${LIMITS.maxFiles} 个 CSV 文件。`);
  }
  const zipTotal = csvEntries.reduce((sum, entry) => sum + entry.uncompressedSize, 0);
  if (zipTotal > LIMITS.maxTotalCsvBytes) {
    throw configInvalid("本批 CSV 解包后总大小超过 4 MiB 限制。");
  }

  const selected = new Set(csvEntries.map((entry) => entry.rawName));
  let decoded: Record<string, Uint8Array>;
  try {
    decoded = unzipSync(new Uint8Array(buffer), {
      filter: (file) => selected.has(file.name),
    });
  } catch (error) {
    throw configInvalid(
      `ZIP 压缩包 ${archiveName} 解压失败：${error instanceof Error ? error.message : "未知错误"}`,
    );
  }

  const result: NormalizedCsvUpload[] = [];
  for (const entry of csvEntries) {
    const bytes = decoded[entry.rawName];
    if (!bytes) {
      throw configInvalid(`ZIP 压缩包 ${archiveName} 解压失败：缺少 ${entry.sourceName}。`);
    }
    if (bytes.byteLength !== entry.uncompressedSize) {
      throw configInvalid(`ZIP 压缩包 ${archiveName} 中的 ${entry.sourceName} 大小不一致。`);
    }
    result.push({
      sourceName: entry.sourceName,
      baseName: entry.baseName,
      bytes: Buffer.from(bytes),
    });
  }
  return result;
}

function expandUploads(uploads: readonly AccountImportUpload[]): NormalizedCsvUpload[] {
  const result: NormalizedCsvUpload[] = [];
  const seenBaseNames = new Set<string>();
  let totalCsvBytes = 0;

  const addCsv = (sourceName: string, baseName: string, bytes: Buffer) => {
    const key = baseName.toLowerCase();
    if (seenBaseNames.has(key)) {
      throw configInvalid(`同一批上传中存在重复的 CSV 文件名：${baseName}。`);
    }
    if (bytes.length > LIMITS.maxCsvBytes) {
      throw configInvalid(`CSV 文件 ${sourceName} 超过 1 MiB 限制。`);
    }
    if (result.length + 1 > LIMITS.maxFiles) {
      throw configInvalid(`单批最多上传 ${LIMITS.maxFiles} 个 CSV 文件。`);
    }
    totalCsvBytes += bytes.length;
    if (totalCsvBytes > LIMITS.maxTotalCsvBytes) {
      throw configInvalid("本批 CSV 解码后总大小超过 4 MiB 限制。");
    }
    seenBaseNames.add(key);
    result.push({ sourceName, baseName, bytes });
  };

  for (const upload of uploads) {
    const named = normalizeUploadName(upload.name);
    const lowerBase = named.baseName.toLowerCase();
    if (lowerBase.endsWith(".zip")) {
      const bytes = decodeBase64Upload(upload.contentBase64, named.sourceName);
      if (bytes.length > LIMITS.maxZipBytes) {
        throw configInvalid(`ZIP 压缩包 ${named.sourceName} 超过 4 MiB 限制。`);
      }
      for (const entry of expandZipUpload(bytes, named.sourceName)) {
        addCsv(entry.sourceName, entry.baseName, entry.bytes);
      }
      continue;
    }
    if (lowerBase.endsWith(".csv")) {
      const bytes = decodeBase64Upload(upload.contentBase64, named.sourceName);
      addCsv(named.sourceName, named.baseName, bytes);
      continue;
    }
    throw configInvalid(`仅支持 .csv 文件或 .zip 压缩包：${named.sourceName}。`);
  }
  return result;
}

function decodeStrictUtf8(bytes: Buffer): string {
  if (bytes.includes(0)) throw new Error("NUL byte");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function createRowErrorAccumulator(): RowErrorAccumulator {
  return {
    stored: [],
    total: 0,
    add(row, message) {
      this.total += 1;
      if (this.stored.length < LIMITS.maxRowErrors) {
        this.stored.push({ row, message });
      }
    },
  };
}

function finalizeErrors(
  fileErrors: AccountImportUploadError[],
  rowErrors: RowErrorAccumulator,
): AccountImportUploadError[] {
  const errors = [...fileErrors, ...rowErrors.stored];
  if (rowErrors.total > LIMITS.maxRowErrors) {
    errors.push({
      row: null,
      message: `另有 ${rowErrors.total - LIMITS.maxRowErrors} 条行级错误未显示。`,
    });
  }
  return errors;
}

function missingRequiredColumns(provider: ProviderId, columns: Record<string, number>): string[] {
  const missing: string[] = [];
  const hasAccount = column(columns, "account", "username", "user", "email", "login") >= 0;

  if (provider === "spaceship") {
    if (!hasAccount) missing.push("account");
    if (column(columns, "api_key", "apikey", "key") < 0) missing.push("api_key");
    if (column(columns, "api_secret", "apisecret", "secret") < 0) missing.push("api_secret");
    return missing;
  }

  if (provider === "hostinger") {
    if (!hasAccount) missing.push("account");
    if (
      column(
        columns,
        "api_token",
        "apitoken",
        "token",
        "access_token",
        "api_key",
        "apikey",
        "key",
      ) < 0
    ) {
      missing.push("api_token");
    }
    return missing;
  }

  if (provider === "openprovider") {
    if (!hasAccount) missing.push("account");
    if (
      column(columns, "password", "pass") < 0 &&
      column(columns, "api_token", "apitoken", "token", "access_token") < 0
    ) {
      missing.push("password 或 api_token");
    }
    return missing;
  }

  if (provider === "namesilo") {
    if (!hasAccount) missing.push("account");
    if (column(columns, "api_key", "apikey", "key", "api", "api_token", "apitoken", "token") < 0) {
      missing.push("api_key");
    }
    return missing;
  }

  if (provider === "ultahost") {
    if (!hasAccount) missing.push("account");
    if (
      column(
        columns,
        "api_key",
        "apikey",
        "key",
        "api",
        "api_token",
        "apitoken",
        "token",
        "access_token",
      ) < 0
    ) {
      missing.push("api_key");
    }
    return missing;
  }

  if (provider === "dynadot") {
    if (!hasAccount) missing.push("account");
    if (column(columns, "api_key", "apikey", "key") < 0) missing.push("api_key");
    if (column(columns, "api_secret", "apisecret", "secret") < 0) missing.push("api_secret");
    return missing;
  }

  if (!hasAccount) missing.push("account");
  if (column(columns, "api_key", "apikey", "key", "api", "api_token", "apitoken", "token") < 0) {
    missing.push("api_key");
  }
  if (column(columns, "account_id", "accountid", "wix_account_id") < 0) {
    missing.push("account_id");
  }
  return missing;
}

function validateCsvContent(upload: NormalizedCsvUpload): ValidatedUpload {
  const base: ValidatedUpload = {
    sourceName: upload.sourceName,
    baseName: upload.baseName,
    bytes: upload.bytes,
    provider: null,
    rowCount: 0,
    columns: [],
    errors: [],
    contentValid: false,
    valid: false,
    targetFile: null,
    targetExists: false,
    targetFileHash: null,
    backupFile: null,
  };

  let text: string;
  try {
    text = decodeStrictUtf8(upload.bytes);
  } catch {
    base.errors.push({
      row: null,
      message: "文件不是有效的 UTF-8 文本或包含 NUL 字节。",
    });
    return base;
  }

  const records = parseCsvRecords(text);
  if (records.length === 0) {
    base.errors.push({ row: null, message: "CSV 为空或没有表头。" });
    return base;
  }

  const header = records[0]?.values ?? [];
  const dataRows = records.slice(1).map((record) => record.values);
  const columns = header.map((value) => value.trim());
  base.rowCount = dataRows.length;
  base.columns = columns;

  const fileErrors: AccountImportUploadError[] = [];
  const rowErrors = createRowErrorAccumulator();

  if (header.length === 0 || header.every((value) => value.trim() === "")) {
    fileErrors.push({ row: null, message: "CSV 表头为空。" });
  }
  const seenHeaderKeys = new Map<string, number>();
  header.forEach((raw, index) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      fileErrors.push({ row: null, message: `表头第 ${index + 1} 列名称为空。` });
      return;
    }
    const key = normalize(trimmed);
    if (!key) return;
    const firstIndex = seenHeaderKeys.get(key);
    if (firstIndex !== undefined) {
      fileErrors.push({
        row: null,
        message: `表头第 ${index + 1} 列列名重复：${trimmed}（与第 ${firstIndex + 1} 列冲突）。`,
      });
      return;
    }
    seenHeaderKeys.set(key, index);
  });

  const columnsMap = buildColumns(header);
  const providerColumn = column(columnsMap, "provider", "registrar");
  const filenameProvider = filenameProviderOf(upload.baseName);
  const rowProviders = new Set<ProviderId>();
  const unknownProviderRows: number[] = [];

  dataRows.forEach((values, index) => {
    const rawProvider = cell(values, providerColumn);
    if (!rawProvider) return;
    const parsed = providerFrom(rawProvider);
    if (parsed) rowProviders.add(parsed);
    else unknownProviderRows.push(index + 1);
  });
  for (const rowNumber of unknownProviderRows) {
    rowErrors.add(rowNumber, "provider 列值不是受支持的注册商。");
  }

  let provider: ProviderId | null = null;
  if (rowProviders.size > 1) {
    const labels = [...rowProviders].map((item) => PROVIDER_LABELS[item]).join("、");
    fileErrors.push({
      row: null,
      message: `文件包含多个注册商（${labels}），单个 CSV 只能对应一个注册商。`,
    });
  } else if (rowProviders.size === 1) {
    const rowProvider = [...rowProviders][0] as ProviderId;
    if (filenameProvider && filenameProvider !== rowProvider) {
      fileErrors.push({
        row: null,
        message: `provider 列指向 ${PROVIDER_LABELS[rowProvider]}，但文件名指向 ${PROVIDER_LABELS[filenameProvider]}，二者冲突。`,
      });
    } else {
      provider = rowProvider;
    }
  } else if (filenameProvider) {
    provider = filenameProvider;
  } else {
    fileErrors.push({
      row: null,
      message:
        "无法识别注册商；请使用 spaceship/hostinger/openprovider/namesilo/wix/ultahost/dynadot 作为文件名，或增加 provider 列。",
    });
  }
  base.provider = provider;

  if (provider) {
    const missing = missingRequiredColumns(provider, columnsMap);
    if (missing.length > 0) {
      fileErrors.push({
        row: null,
        message: `缺少必需字段：${missing.join("、")}。`,
      });
    }

    const seenAccounts = new Set<string>();
    for (const [index, values] of dataRows.entries()) {
      const rowNumber = index + 1;
      if (values.length !== header.length) {
        rowErrors.add(
          rowNumber,
          `列数与表头不一致（表头 ${header.length} 列，本行 ${values.length} 列）。`,
        );
      }
      if (providerColumn >= 0) {
        const rawProvider = cell(values, providerColumn);
        if (rawProvider) {
          const parsedProvider = providerFrom(rawProvider);
          if (parsedProvider && parsedProvider !== provider) {
            rowErrors.add(rowNumber, "provider 列值与文件注册商不一致。");
          }
        }
      }
      const credentialResult = credentialsFor(provider, values, columnsMap);
      if (!credentialResult.credentials) {
        rowErrors.add(rowNumber, credentialResult.message ?? "凭据不完整或格式不正确。");
      }
      const account = accountFrom(values, columnsMap);
      if (!account) {
        rowErrors.add(rowNumber, "账号（account）为空。");
      } else if (account.length > 320) {
        rowErrors.add(rowNumber, "账号（account）超过 320 字符。");
      } else {
        const accountKey = normalizeAccountIdentifier(account);
        if (seenAccounts.has(accountKey)) {
          rowErrors.add(rowNumber, `同一文件中账号重复（${account}）。`);
        } else {
          seenAccounts.add(accountKey);
        }
      }
      const label = resolveLabel(provider, values, columnsMap, null, rowNumber);
      if (label.length > 80) {
        rowErrors.add(rowNumber, "账号显示名（label）超过 80 字符。");
      }
    }
  }

  base.errors = finalizeErrors(fileErrors, rowErrors);
  base.contentValid = base.errors.length === 0;
  base.valid = base.contentValid;
  return base;
}

export function resolveAccountTarget(
  directory: string,
  directoryFiles: ReturnType<typeof readImportDirectory>,
  provider: ProviderId,
  now: Date,
): TargetResolution {
  const label = PROVIDER_LABELS[provider];
  const exact = directoryFiles.filter((file) => !file.error && file.provider === provider);
  const mixed = directoryFiles.filter(
    (file) =>
      !file.error &&
      file.provider !== provider &&
      file.rows.some((row) => row.provider === provider),
  );
  const damagedNamed = directoryFiles.filter(
    (file) => file.error && filenameProviderOf(file.name) === provider,
  );

  const reasons: string[] = [];
  if (exact.length > 1) {
    reasons.push(`存在多个 ${label} CSV 文件（${exact.map((file) => file.name).join("、")}）`);
  }
  if (mixed.length > 0) {
    reasons.push(
      `存在包含 ${label} 行但不是单一 ${label} 的文件（${mixed
        .map((file) => file.name)
        .join("、")}）`,
    );
  }
  if (damagedNamed.length > 0) {
    reasons.push(
      `属于 ${label} 但无法解析的文件（${damagedNamed.map((file) => file.name).join("、")}）`,
    );
  }
  if (reasons.length > 0) {
    return {
      targetFile: null,
      targetExists: false,
      targetFileHash: null,
      backupFile: null,
      error: `无法确定 ${label} 的覆盖目标：${reasons.join("；")}，请先手动处理。`,
    };
  }

  const existing = exact[0];
  if (existing) {
    return {
      targetFile: existing.name,
      targetExists: true,
      targetFileHash: existing.contentHash,
      backupFile: predictBackupFile(directory, existing.name, now),
      error: null,
    };
  }

  const canonical = PROVIDER_FILE_NAMES[provider] ?? `${provider}.csv`;
  const occupied =
    directoryFiles.some((file) => file.name.toLowerCase() === canonical.toLowerCase()) ||
    fs.existsSync(path.join(directory, canonical));
  if (occupied) {
    return {
      targetFile: null,
      targetExists: false,
      targetFileHash: null,
      backupFile: null,
      error: `无法新建 ${canonical}：该文件名已被占用，请先手动处理。`,
    };
  }
  return {
    targetFile: canonical,
    targetExists: false,
    targetFileHash: null,
    backupFile: null,
    error: null,
  };
}

function toPublicFile(file: ValidatedUpload): AccountImportUploadFileResult {
  return {
    sourceName: file.sourceName,
    provider: file.provider,
    targetFile: file.targetFile,
    targetExists: file.targetExists,
    targetFileHash: file.targetFileHash,
    backupFile: file.backupFile,
    rowCount: file.rowCount,
    columns: file.columns,
    valid: file.valid,
    errors: file.errors,
  };
}

function analyzeUploads(
  directory: string,
  uploads: readonly AccountImportUpload[],
): AnalysisResult {
  const directoryFiles = readImportDirectory(directory, []);
  const expanded = expandUploads(uploads);
  const now = new Date();
  const files = expanded.map((upload) => validateCsvContent(upload));

  for (const file of files) {
    if (!file.provider) {
      file.valid = false;
      continue;
    }
    const target = resolveAccountTarget(directory, directoryFiles, file.provider, now);
    if (target.error) {
      file.errors = [...file.errors, { row: null, message: target.error }];
      file.valid = false;
      continue;
    }
    file.targetFile = target.targetFile;
    file.targetExists = target.targetExists;
    file.targetFileHash = target.targetFileHash;
    file.backupFile = target.backupFile;
    file.valid = file.errors.length === 0;
  }

  const batchErrors: string[] = [];
  const targetGroups = new Map<string, ValidatedUpload[]>();
  for (const file of files) {
    if (!file.targetFile) continue;
    const key = file.targetFile.toLowerCase();
    const group = targetGroups.get(key) ?? [];
    group.push(file);
    targetGroups.set(key, group);
  }
  for (const group of targetGroups.values()) {
    if (group.length <= 1) continue;
    const targetFile = group[0]?.targetFile ?? "";
    batchErrors.push(
      `多个上传文件指向同一目标文件 ${targetFile}：${group
        .map((file) => file.sourceName)
        .join("、")}。`,
    );
  }

  const valid = batchErrors.length === 0 && files.every((file) => file.valid);
  return {
    directory,
    files,
    validation: {
      directory,
      valid,
      files: files.map(toPublicFile),
      errors: batchErrors,
    },
  };
}

export function validateAccountConfigUpload(
  directory: string,
  uploads: readonly AccountImportUpload[],
): AccountImportUploadValidation {
  return analyzeUploads(directory, uploads).validation;
}

function assertUploadsApplyable(analysis: AnalysisResult): void {
  const firstInvalidContent = analysis.files.find((file) => !file.contentValid);
  if (firstInvalidContent) {
    const firstError = firstInvalidContent.errors[0];
    const prefix = firstInvalidContent.sourceName ? `（${firstInvalidContent.sourceName}）` : "";
    const rowPrefix = firstError?.row ? `第 ${firstError.row} 行：` : "";
    throw new AccountImportError(
      "VALIDATION_ERROR",
      `上传配置校验失败${prefix}：${rowPrefix}${firstError?.message ?? "配置内容不合法。"}`,
    );
  }
  if (analysis.validation.errors.length > 0) {
    throw configInvalid(analysis.validation.errors[0] ?? "上传配置存在批次级冲突。");
  }
  const invalidTarget = analysis.files.find((file) => !file.valid);
  if (invalidTarget) {
    throw configInvalid(invalidTarget.errors.at(-1)?.message ?? "无法确定覆盖目标。");
  }
}

function assertExpectedTargets(
  files: ValidatedUpload[],
  expectedTargets: AccountImportUploadApplyRequest["expectedTargets"],
): void {
  const expected = new Map<string, string | null>();
  for (const item of expectedTargets) {
    if (expected.has(item.file)) throw configChanged();
    expected.set(item.file, item.fileHash);
  }
  if (expected.size !== files.length) throw configChanged();
  for (const file of files) {
    if (!file.provider || !file.targetFile) throw configChanged();
    if (!expected.has(file.targetFile)) throw configChanged();
    if (expected.get(file.targetFile) !== file.targetFileHash) throw configChanged();
  }
}

function verifyTargetState(directory: string, files: ValidatedUpload[]): void {
  for (const file of files) {
    if (!file.targetFile) throw configChanged();
    const targetPath = path.join(directory, file.targetFile);
    if (file.targetExists) {
      let stats: fs.Stats;
      let currentHash: string;
      try {
        stats = fs.statSync(targetPath);
        if (!stats.isFile()) throw configChanged();
        currentHash = fileHash(fs.readFileSync(targetPath, "utf8"));
      } catch (error) {
        if (error instanceof AccountImportError) throw error;
        if ((error as NodeJS.ErrnoException).code === "ENOENT") throw configChanged();
        throw new AccountImportError(
          "CONFIG_WRITE_FAILED",
          `无法读取配置文件 ${file.targetFile}：${
            error instanceof Error ? error.message : "未知错误"
          }`,
        );
      }
      if (currentHash !== file.targetFileHash) throw configChanged();
    } else if (fs.existsSync(targetPath)) {
      throw configChanged();
    }
  }
}

export function createBackupFile(
  directory: string,
  targetFile: string,
  originalBytes: Buffer,
  mode: number | undefined,
  now: Date,
): { backupFile: string; backupPath: string } {
  for (let sequence = 1; sequence <= 100_000; sequence += 1) {
    const backupFile = backupFileNameFor(targetFile, now, sequence);
    const backupPath = path.join(directory, backupFile);
    let created = false;
    try {
      const fd = fs.openSync(backupPath, "wx", mode);
      created = true;
      try {
        fs.writeFileSync(fd, originalBytes);
      } finally {
        fs.closeSync(fd);
      }
      if (mode !== undefined) {
        try {
          fs.chmodSync(backupPath, mode);
        } catch {
          /* Windows 上保留默认权限即可 */
        }
      }
      return { backupFile, backupPath };
    } catch (error) {
      if (created) {
        try {
          fs.rmSync(backupPath, { force: true });
        } catch {
          /* 清理失败不覆盖原始错误 */
        }
      }
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw new AccountImportError(
        "CONFIG_WRITE_FAILED",
        `无法创建备份文件 ${backupFile}：${error instanceof Error ? error.message : "未知错误"}`,
      );
    }
  }
  throw new AccountImportError(
    "CONFIG_WRITE_FAILED",
    `无法为 ${targetFile} 创建唯一的备份文件名。`,
  );
}

export function writeTargetBytesAtomic(
  targetPath: string,
  bytes: Buffer,
  mode: number | undefined,
  mustNotExist: boolean,
): void {
  const fileName = path.basename(targetPath);
  const tempPath = path.join(path.dirname(targetPath), `.${fileName}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tempPath, bytes, mode === undefined ? undefined : { mode });
    if (mode !== undefined) {
      try {
        fs.chmodSync(tempPath, mode);
      } catch {
        /* Windows 上保留默认权限即可 */
      }
    }
    if (mustNotExist && fs.existsSync(targetPath)) {
      throw configChanged(`配置文件 ${fileName} 已存在，请重新校验后再导入。`);
    }
    fs.renameSync(tempPath, targetPath);
  } catch (error) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      /* 清理临时文件失败不覆盖原始错误 */
    }
    if (error instanceof AccountImportError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && !mustNotExist) {
      throw configChanged(`配置文件 ${fileName} 已不存在，请重新校验后再导入。`);
    }
    throw new AccountImportError(
      "CONFIG_WRITE_FAILED",
      `无法写入配置文件 ${fileName}：${error instanceof Error ? error.message : "未知错误"}`,
    );
  }
}

function rollbackAppliedRecords(
  records: AppliedRecord[],
  logger: AccountUploadLogger | undefined,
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
        if (fs.existsSync(record.targetPath)) {
          throw new Error("新建目标文件仍然存在。");
        }
      }
    } catch (error) {
      logger?.error(
        {
          targetFile: record.targetFile,
          backupFile: record.backupFile,
          error: error instanceof Error ? error.message : String(error),
        },
        "Account config upload rollback failed",
      );
    }
  }
}

export function applyAccountConfigUpload(
  directory: string,
  request: AccountImportUploadApplyRequest,
  logger?: AccountUploadLogger,
): AccountImportUploadAppliedFile[] {
  const analysis = analyzeUploads(directory, request.uploads);
  assertUploadsApplyable(analysis);
  assertExpectedTargets(analysis.files, request.expectedTargets);
  verifyTargetState(directory, analysis.files);

  const targets = analysis.files
    .filter((file): file is ValidatedUpload & { provider: ProviderId; targetFile: string } =>
      Boolean(file.provider && file.targetFile),
    )
    .sort((left, right) => left.targetFile.localeCompare(right.targetFile));
  const now = new Date();
  const appliedRecords: AppliedRecord[] = [];

  try {
    for (const target of targets) {
      const targetPath = path.join(directory, target.targetFile);
      if (target.targetExists) {
        let stats: fs.Stats;
        let originalBytes: Buffer;
        try {
          stats = fs.statSync(targetPath);
          if (!stats.isFile()) throw configChanged();
          originalBytes = fs.readFileSync(targetPath);
        } catch (error) {
          if (error instanceof AccountImportError) throw error;
          if ((error as NodeJS.ErrnoException).code === "ENOENT") throw configChanged();
          throw new AccountImportError(
            "CONFIG_WRITE_FAILED",
            `无法读取配置文件 ${target.targetFile}：${
              error instanceof Error ? error.message : "未知错误"
            }`,
          );
        }
        if (fileHash(originalBytes.toString("utf8")) !== target.targetFileHash) {
          throw configChanged();
        }
        const backup = createBackupFile(
          directory,
          target.targetFile,
          originalBytes,
          stats.mode,
          now,
        );
        try {
          writeTargetBytesAtomic(targetPath, target.bytes, stats.mode, false);
        } catch (error) {
          try {
            fs.rmSync(backup.backupPath, { force: true });
          } catch {
            /* 备份清理失败不覆盖原始错误 */
          }
          throw error;
        }
        appliedRecords.push({
          sourceName: target.sourceName,
          provider: target.provider,
          targetFile: target.targetFile,
          targetPath,
          existed: true,
          backupFile: backup.backupFile,
          backupPath: backup.backupPath,
          mode: stats.mode,
          rowCount: target.rowCount,
        });
      } else {
        if (fs.existsSync(targetPath)) throw configChanged();
        writeTargetBytesAtomic(targetPath, target.bytes, undefined, true);
        appliedRecords.push({
          sourceName: target.sourceName,
          provider: target.provider,
          targetFile: target.targetFile,
          targetPath,
          existed: false,
          backupFile: null,
          backupPath: null,
          mode: undefined,
          rowCount: target.rowCount,
        });
      }
    }
  } catch (error) {
    rollbackAppliedRecords(appliedRecords, logger);
    if (error instanceof AccountImportError) throw error;
    throw new AccountImportError(
      "CONFIG_WRITE_FAILED",
      `无法写入配置文件：${error instanceof Error ? error.message : "未知错误"}`,
    );
  }

  return appliedRecords.map((record) => ({
    sourceName: record.sourceName,
    provider: record.provider,
    targetFile: record.targetFile,
    backupFile: record.backupFile,
    rows: record.rowCount,
    created: !record.existed,
  }));
}
