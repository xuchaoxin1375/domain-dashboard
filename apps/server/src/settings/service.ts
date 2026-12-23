import os from "node:os";
import path from "node:path";
import {
  DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS,
  DEFAULT_LIST_PAGE_SIZE,
  DEFAULT_PREFILL_MISSING_PROFILE_FROM_CONFIG,
  DEFAULT_SKIP_FRESH_MINUTES,
  DEFAULT_WHOIS_CONCURRENCY,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  listPageSizeSchema,
  MAX_SKIP_FRESH_MINUTES,
  type Settings,
  type SettingsUpdate,
  settingsSchema,
  whoisConcurrencySchema,
} from "@domain-dashboard/shared";
import { repoRoot } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { getSetting, setSetting } from "../db/settings.js";

const SETTING_KEYS = {
  syncSkipFreshMinutes: "sync.skipFreshMinutes",
  domainsIgnoreAuthFailedAccounts: "domains.ignoreAuthFailedAccounts",
  listsDefaultPageSize: "lists.defaultPageSize",
  whoisConcurrency: "whois.concurrency",
  accountsDirectory: "accounts.directory",
  accountsPrefillMissingProfileFromConfig: "accounts.prefillMissingProfileFromConfig",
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

export function readPrefillMissingProfileFromConfig(database: AppDatabase): boolean {
  const raw = getSetting(database, SETTING_KEYS.accountsPrefillMissingProfileFromConfig);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return DEFAULT_PREFILL_MISSING_PROFILE_FROM_CONFIG;
}

export function readSkipFreshMinutes(database: AppDatabase): number {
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

export function readIgnoreAuthFailedAccounts(database: AppDatabase): boolean {
  const raw = getSetting(database, SETTING_KEYS.domainsIgnoreAuthFailedAccounts);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS;
}

export function readWhoisConcurrency(database: AppDatabase): number {
  const raw = getSetting(database, SETTING_KEYS.whoisConcurrency);
  if (raw === null) return DEFAULT_WHOIS_CONCURRENCY;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return DEFAULT_WHOIS_CONCURRENCY;
  const value = Number(trimmed);
  if (String(value) !== trimmed) return DEFAULT_WHOIS_CONCURRENCY;
  const parsed = whoisConcurrencySchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_WHOIS_CONCURRENCY;
}

function readDefaultListPageSize(database: AppDatabase): ListPageSize {
  const raw = getSetting(database, SETTING_KEYS.listsDefaultPageSize);
  if (raw === null) return DEFAULT_LIST_PAGE_SIZE;
  const trimmed = raw.trim();
  if (
    !/^\d+$/.test(trimmed) ||
    !(LIST_PAGE_SIZE_OPTIONS as readonly number[]).includes(Number(trimmed))
  ) {
    return DEFAULT_LIST_PAGE_SIZE;
  }
  const parsed = listPageSizeSchema.safeParse(Number(trimmed));
  if (!parsed.success || String(parsed.data) !== trimmed) return DEFAULT_LIST_PAGE_SIZE;
  return parsed.data;
}

export function readSettings(database: AppDatabase, defaultAccountsDirectory: string): Settings {
  return settingsSchema.parse({
    sync: {
      skipFreshMinutes: readSkipFreshMinutes(database),
    },
    domains: {
      ignoreAuthFailedAccounts: readIgnoreAuthFailedAccounts(database),
    },
    lists: {
      defaultPageSize: readDefaultListPageSize(database),
    },
    whois: {
      concurrency: readWhoisConcurrency(database),
    },
    accounts: {
      directory: readAccountsDirectory(database, defaultAccountsDirectory),
      prefillMissingProfileFromConfig: readPrefillMissingProfileFromConfig(database),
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
    const ignoreAuthFailedAccounts = update.domains?.ignoreAuthFailedAccounts;
    if (ignoreAuthFailedAccounts !== undefined) {
      setSetting(
        database,
        SETTING_KEYS.domainsIgnoreAuthFailedAccounts,
        String(ignoreAuthFailedAccounts),
      );
    }
    const defaultListPageSize = update.lists?.defaultPageSize;
    if (defaultListPageSize !== undefined) {
      setSetting(database, SETTING_KEYS.listsDefaultPageSize, String(defaultListPageSize));
    }
    const whoisConcurrency = update.whois?.concurrency;
    if (whoisConcurrency !== undefined) {
      setSetting(database, SETTING_KEYS.whoisConcurrency, String(whoisConcurrency));
    }
    const accountsDirectory = update.accounts?.directory;
    if (accountsDirectory !== undefined) {
      setSetting(
        database,
        SETTING_KEYS.accountsDirectory,
        normalizeAccountsDirectory(accountsDirectory),
      );
    }
    const prefillMissingProfileFromConfig = update.accounts?.prefillMissingProfileFromConfig;
    if (prefillMissingProfileFromConfig !== undefined) {
      setSetting(
        database,
        SETTING_KEYS.accountsPrefillMissingProfileFromConfig,
        String(prefillMissingProfileFromConfig),
      );
    }
  });
  apply();
  return readSettings(database, defaultAccountsDirectory);
}
