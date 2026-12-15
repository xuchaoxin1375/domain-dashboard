import {
  DEFAULT_SKIP_FRESH_MINUTES,
  MAX_SKIP_FRESH_MINUTES,
  type Settings,
  type SettingsUpdate,
  settingsSchema,
} from "@domain-dashboard/shared";
import type { AppDatabase } from "../db/client.js";
import { getSetting, setSetting } from "../db/settings.js";

const SETTING_KEYS = {
  syncSkipFreshMinutes: "sync.skipFreshMinutes",
} as const;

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

export function readSettings(database: AppDatabase): Settings {
  return settingsSchema.parse({
    sync: {
      skipFreshMinutes: readSkipFreshMinutes(database),
    },
  });
}

export function updateSettings(database: AppDatabase, update: SettingsUpdate): Settings {
  const apply = database.sqlite.transaction(() => {
    const skipFreshMinutes = update.sync?.skipFreshMinutes;
    if (skipFreshMinutes !== undefined) {
      setSetting(database, SETTING_KEYS.syncSkipFreshMinutes, String(skipFreshMinutes));
    }
  });
  apply();
  return readSettings(database);
}
