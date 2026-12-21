import { ACCOUNT_IMPORT_UPLOAD_LIMITS } from "@domain-dashboard/shared";

const LIMITS = ACCOUNT_IMPORT_UPLOAD_LIMITS;

export interface AccountUploadPlanItem<T> {
  file: T;
  sourceName: string;
}

export interface AccountUploadPlan<T> {
  items: AccountUploadPlanItem<T>[];
  error: string | null;
}

export function isCsvFileName(name: string): boolean {
  return name.toLowerCase().endsWith(".csv");
}

export function isZipFileName(name: string): boolean {
  return name.toLowerCase().endsWith(".zip");
}

export function uploadBaseName(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const segments = normalized.split("/").filter((segment) => segment !== "");
  return segments.at(-1) ?? normalized;
}

export function base64FromBytes(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function readBlobAsBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return base64FromBytes(new Uint8Array(buffer));
}

function checkCsvSizes(entries: Array<{ sourceName: string; size: number }>): string | null {
  if (entries.length > LIMITS.maxFiles) {
    return `单批最多上传 ${LIMITS.maxFiles} 个 CSV 文件。`;
  }
  let total = 0;
  for (const entry of entries) {
    if (entry.size > LIMITS.maxCsvBytes) {
      return `文件 ${entry.sourceName} 超过 1 MiB 限制。`;
    }
    total += entry.size;
    if (total > LIMITS.maxTotalCsvBytes) {
      return "所选 CSV 合计超过 4 MiB 限制。";
    }
  }
  return null;
}

function planCsvEntries<T extends { name: string; size: number }>(
  entries: Array<{ file: T; sourceName: string; baseName: string }>,
  emptyError: string,
): AccountUploadPlan<T> {
  if (entries.length === 0) return { items: [], error: emptyError };
  const seen = new Map<string, string>();
  for (const entry of entries) {
    const key = entry.baseName.toLowerCase();
    if (seen.has(key)) {
      return {
        items: [],
        error: `所选文件中存在重复的 CSV 文件名：${entry.baseName}。`,
      };
    }
    seen.set(key, entry.baseName);
  }
  const sizeError = checkCsvSizes(
    entries.map((entry) => ({ sourceName: entry.sourceName, size: entry.file.size })),
  );
  if (sizeError) return { items: [], error: sizeError };
  return {
    items: entries.map((entry) => ({ file: entry.file, sourceName: entry.sourceName })),
    error: null,
  };
}

export function planCsvFiles<T extends { name: string; size: number }>(
  files: readonly T[],
): AccountUploadPlan<T> {
  const csvFiles = files.filter((file) => isCsvFileName(file.name));
  return planCsvEntries(
    csvFiles.map((file) => ({
      file,
      sourceName: file.name,
      baseName: uploadBaseName(file.name),
    })),
    "所选文件中没有 .csv 文件。",
  );
}

export function planFolderFiles<
  T extends { name: string; size: number; webkitRelativePath?: string },
>(files: readonly T[]): AccountUploadPlan<T> {
  const csvFiles = files.filter((file) => isCsvFileName(file.name));
  return planCsvEntries(
    csvFiles.map((file) => {
      const sourceName = (file.webkitRelativePath?.trim() || file.name).replace(/\\/g, "/");
      return {
        file,
        sourceName,
        baseName: uploadBaseName(sourceName),
      };
    }),
    "所选文件夹中没有 .csv 文件。",
  );
}

export function planZipFile<T extends { name: string; size: number }>(
  file: T | undefined,
): AccountUploadPlan<T> {
  if (!file) return { items: [], error: null };
  if (!isZipFileName(file.name)) {
    return { items: [], error: "请选择 .zip 压缩包。" };
  }
  if (file.size > LIMITS.maxZipBytes) {
    return { items: [], error: `ZIP 压缩包 ${file.name} 超过 4 MiB 限制。` };
  }
  return { items: [{ file, sourceName: file.name }], error: null };
}
