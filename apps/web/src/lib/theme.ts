import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { type RevealOrigin, runThemeReveal } from "./theme-transition.js";

export const THEME_STORAGE_KEY = "domain-dashboard.theme.v1";
export const THEME_PREFERENCES = ["system", "light", "dark"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type EffectiveTheme = "light" | "dark";

export interface ThemeSnapshot {
  preference: ThemePreference;
  effectiveTheme: EffectiveTheme;
}

export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function normalizeThemePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): EffectiveTheme {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  return systemPrefersDark ? "dark" : "light";
}

function defaultStorage(): ThemeStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readThemePreference(
  storage: ThemeStorage | null = defaultStorage(),
): ThemePreference {
  if (!storage) return "system";
  try {
    return normalizeThemePreference(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function writeThemePreference(
  preference: ThemePreference,
  storage: ThemeStorage | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(THEME_STORAGE_KEY, normalizeThemePreference(preference));
    return true;
  } catch {
    return false;
  }
}

export function applyEffectiveTheme(
  effectiveTheme: EffectiveTheme,
  root: HTMLElement | null = typeof document !== "undefined" ? document.documentElement : null,
): void {
  if (!root) return;
  root.dataset.theme = effectiveTheme;
  root.style.colorScheme = effectiveTheme;
}

const SERVER_SNAPSHOT: ThemeSnapshot = { preference: "system", effectiveTheme: "light" };

let snapshot: ThemeSnapshot = SERVER_SNAPSHOT;
let systemPrefersDark = false;
let mediaQuery: MediaQueryList | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function updateTheme(preference: ThemePreference, effectiveTheme: EffectiveTheme) {
  applyEffectiveTheme(effectiveTheme);
  if (snapshot.preference === preference && snapshot.effectiveTheme === effectiveTheme) return;
  snapshot = { preference, effectiveTheme };
  notify();
}

function handleMediaChange(event: MediaQueryListEvent) {
  systemPrefersDark = event.matches;
  if (snapshot.preference !== "system") return;
  const effectiveTheme = resolveEffectiveTheme("system", systemPrefersDark);
  updateTheme("system", effectiveTheme);
}

function handleStorageChange(event: StorageEvent) {
  if (event.key !== THEME_STORAGE_KEY) return;
  const preference = normalizeThemePreference(event.newValue);
  systemPrefersDark = mediaQuery?.matches ?? systemPrefersDark;
  const effectiveTheme = resolveEffectiveTheme(preference, systemPrefersDark);
  updateTheme(preference, effectiveTheme);
}

/**
 * Applies the stored or system theme before React renders and keeps it in sync with
 * system appearance changes and same-origin tabs.
 */
export function initializeTheme(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  const preference = readThemePreference();
  mediaQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  systemPrefersDark = mediaQuery?.matches ?? false;
  const effectiveTheme = resolveEffectiveTheme(preference, systemPrefersDark);
  applyEffectiveTheme(effectiveTheme);
  snapshot = { preference, effectiveTheme };
  if (mediaQuery) {
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleMediaChange);
    } else {
      mediaQuery.addListener(handleMediaChange);
    }
  }
  window.addEventListener("storage", handleStorageChange);
}

export interface SetThemePreferenceOptions {
  /** When provided and the effective theme changes, reveal it around this viewport point. */
  revealOrigin?: RevealOrigin | null;
}

export function setThemePreference(
  next: ThemePreference,
  options: SetThemePreferenceOptions = {},
): void {
  const preference = normalizeThemePreference(next);
  writeThemePreference(preference);
  systemPrefersDark = mediaQuery?.matches ?? systemPrefersDark;
  const effectiveTheme = resolveEffectiveTheme(preference, systemPrefersDark);
  const origin = options.revealOrigin;
  if (origin && snapshot.effectiveTheme !== effectiveTheme) {
    runThemeReveal(origin, () => {
      flushSync(() => updateTheme(preference, effectiveTheme));
    });
    return;
  }
  updateTheme(preference, effectiveTheme);
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getThemeSnapshot(): ThemeSnapshot {
  return snapshot;
}

export function getThemeServerSnapshot(): ThemeSnapshot {
  return SERVER_SNAPSHOT;
}

export function useTheme(): ThemeSnapshot {
  return useSyncExternalStore(subscribeTheme, getThemeSnapshot, getThemeServerSnapshot);
}
