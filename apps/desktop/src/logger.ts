import fs from "node:fs";
import path from "node:path";
import type { LogFn, LogLevel } from "./types.js";

export interface DesktopLogger {
  log: LogFn;
  logFilePath: string;
}

function formatFields(fields: Record<string, unknown> | undefined): string {
  if (!fields || Object.keys(fields).length === 0) return "";
  try {
    return ` ${JSON.stringify(fields)}`;
  } catch {
    return "";
  }
}

export function createDesktopLogger(logDir: string): DesktopLogger {
  fs.mkdirSync(logDir, { recursive: true });
  const logFilePath = path.join(logDir, "desktop.log");
  const log: LogFn = (level: LogLevel, message: string, fields?: Record<string, unknown>) => {
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${message}${formatFields(fields)}\n`;
    try {
      fs.appendFileSync(logFilePath, line, "utf8");
    } catch {
      // Logging must not break desktop lifecycle handling.
    }
  };
  return { log, logFilePath };
}

export function appendLogFile(filePath: string, chunk: string): void {
  try {
    fs.appendFileSync(filePath, chunk, "utf8");
  } catch {
    // Best effort service log persistence.
  }
}
