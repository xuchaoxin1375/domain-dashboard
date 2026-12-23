export interface PopoverWidthConfig {
  storageKey: string;
  label: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
}

export function clampPopoverWidth(width: number, config: PopoverWidthConfig): number {
  if (!Number.isFinite(width)) return config.defaultWidth;
  return Math.min(config.maxWidth, Math.max(config.minWidth, Math.round(width)));
}

export function parseStoredPopoverWidth(raw: string | null, config: PopoverWidthConfig): number {
  if (raw === null || raw.trim() === "") return config.defaultWidth;
  const value = Number(raw);
  return Number.isFinite(value) ? clampPopoverWidth(value, config) : config.defaultWidth;
}

export function loadPopoverWidth(storageKey: string, config: PopoverWidthConfig): number {
  try {
    return parseStoredPopoverWidth(localStorage.getItem(storageKey), config);
  } catch {
    return config.defaultWidth;
  }
}

export function savePopoverWidth(storageKey: string, width: number): void {
  try {
    localStorage.setItem(storageKey, String(width));
  } catch {
    /* ignore storage errors */
  }
}

export function clearPopoverWidth(storageKey: string): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    /* ignore storage errors */
  }
}
