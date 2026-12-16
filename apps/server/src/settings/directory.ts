import fs from "node:fs";
import type { AccountDirectoryValidation } from "@domain-dashboard/shared";
import { HttpError } from "../http/errors.js";
import { normalizeAccountsDirectory } from "./service.js";

type DirectoryStatus = AccountDirectoryValidation["status"];

interface DirectoryInspection {
  status: DirectoryStatus;
  csvFileCount: number | null;
}

function errorCode(error: unknown): string | undefined {
  if (error && typeof error === "object" && "code" in error) {
    return typeof error.code === "string" ? error.code : undefined;
  }
  return undefined;
}

function inspectDirectory(directory: string): DirectoryInspection {
  let stats: fs.Stats;
  try {
    stats = fs.statSync(directory);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT") return { status: "not_found", csvFileCount: null };
    if (code === "ENOTDIR") return { status: "not_directory", csvFileCount: null };
    return { status: "unreadable", csvFileCount: null };
  }
  if (!stats.isDirectory()) return { status: "not_directory", csvFileCount: null };
  try {
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    const csvFileCount = entries.filter(
      (entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".csv"),
    ).length;
    return { status: "ok", csvFileCount };
  } catch {
    return { status: "unreadable", csvFileCount: null };
  }
}

function validationMessage(status: DirectoryStatus, directory: string): string {
  if (status === "ok") return "目录可用";
  if (status === "not_found") return `目录不存在：${directory}`;
  if (status === "not_directory") return `路径不是目录：${directory}`;
  return `无法读取目录（权限不足或不可访问）：${directory}`;
}

export function checkAccountsDirectory(rawDirectory: string): AccountDirectoryValidation {
  const input = rawDirectory.trim();
  const directory = normalizeAccountsDirectory(input);
  const inspection = inspectDirectory(directory);
  return {
    valid: inspection.status === "ok",
    status: inspection.status,
    input,
    directory,
    message: validationMessage(inspection.status, directory),
    csvFileCount: inspection.csvFileCount,
  };
}

function accountsDirectoryErrorMessage(
  status: Exclude<DirectoryStatus, "ok">,
  directory: string,
): string {
  if (status === "not_found") return `账号配置目录不存在：${directory}`;
  if (status === "not_directory") return `账号配置路径不是目录：${directory}`;
  return `账号配置目录无法读取（权限不足或不可访问）：${directory}`;
}

export function requireReadableAccountsDirectory(rawDirectory: string): string {
  const check = checkAccountsDirectory(rawDirectory);
  if (check.status !== "ok") {
    throw new HttpError(
      404,
      "CONFIG_NOT_FOUND",
      accountsDirectoryErrorMessage(check.status, check.directory),
    );
  }
  return check.directory;
}
