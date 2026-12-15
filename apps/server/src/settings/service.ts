import os from "node:os";
import path from "node:path";
import {
  DEFAULT_SKIP_FRESH_MINUTES,
  MAX_SKIP_FRESH_MINUTES,
  type Settings,
  type SettingsUpdate,
  settingsSchema,
} from "@domain-dashboard/shared";
import { repoRoot } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { getSetting, setSetting } from "../db/settings.js";

const SETTING_KEYS = {
  syncSkipFreshMinutes: "sync.skipFreshMinutes",
  accountsDirectory: "accounts.directory",
} as const;

export function normalizeAccountsDirectory(raw: string): string {
  const value = raw.trim();
  if (value === "~") return os.homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.resolve(os.homedir(), value.slice(2));
  }
  return path.resolve(repoRoot, value);
}

export function readAccountsDirectory(database: AppDatabase, defaultDirectory: string): string {
  const saved = getSetting(database, SETTING_KEYS.accountsDirectory)?.trim();
  return normalizeAccountsDirectory(saved || defaultDirectory);
}

function readSkipFreshMinutes(database: AppDatabase): number {
  const raw = getSetting(database, SETTING_KEYS.syncSkipFreshMinutes);
  if (raw === null) return DEFAULT_SKIP_FRESH_MINUTES;
  const value = Number(raw);
  if (
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_SKIP_FRESH_MINUTES ||
    String(value) !== raw.trim()
  ) {
    return DEFAULT_SKIP_FRESH_MINUTES;
  }
  return value;
}

export function readSettings(database: AppDatabase, defaultAccountsDirectory: string): Settings {
  return settingsSchema.parse({
    sync: {
      skipFreshMinutes: readSkipFreshMinutes(database),
    },
    accounts: {
      directory: readAccountsDirectory(database, defaultAccountsDirectory),
    },
  });
}

export function updateSettings(
  database: AppDatabase,
  update: SettingsUpdate,
  defaultAccountsDirectory: string,
): Settings {
  const apply = database.sqlite.transaction(() => {
    const skipFreshMinutes = update.sync?.skipFreshMinutes;
    if (skipFreshMinutes !== undefined) {
      setSetting(database, SETTING_KEYS.syncSkipFreshMinutes, String(skipFreshMinutes));
    }
    const accountsDirectory = update.accounts?.directory;
    if (accountsDirectory !== undefined) {
      setSetting(
        database,
        SETTING_KEYS.accountsDirectory,
        normalizeAccountsDirectory(accountsDirectory),
      );
    }
  });
  apply();
  return readSettings(database, defaultAccountsDirectory);
}
