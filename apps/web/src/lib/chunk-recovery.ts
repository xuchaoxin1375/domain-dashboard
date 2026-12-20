export const CHUNK_RELOAD_STORAGE_KEY = "domain-dashboard.chunk-reload-at";
export const CHUNK_RELOAD_COOLDOWN_MS = 10_000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PreloadEventLike {
  preventDefault(): void;
}

export interface PreloadTargetLike {
  addEventListener(type: string, listener: (event: PreloadEventLike) => void): void;
  removeEventListener(type: string, listener: (event: PreloadEventLike) => void): void;
}

export interface ChunkReloadOptions {
  storage?: StorageLike | null;
  now?: number;
  reload?: () => void;
  cooldownMs?: number;
}

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk [\w-]+ failed|ChunkLoadError/i;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "object" && error !== null && "name" in error) {
    const name = (error as { name?: unknown }).name;
    if (name === "ChunkLoadError") return true;
  }
  const message = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  return CHUNK_ERROR_PATTERN.test(message);
}

function resolveStorage(storage: StorageLike | null | undefined): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function resolveReload(reload: (() => void) | undefined): () => void {
  return reload ?? (() => window.location.reload());
}

export function claimChunkReloadSlot(
  storage: StorageLike | null,
  now: number,
  cooldownMs = CHUNK_RELOAD_COOLDOWN_MS,
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const previous = raw === null ? Number.NaN : Number(raw);
    if (
      Number.isFinite(previous) &&
      previous > 0 &&
      now >= previous &&
      now - previous < cooldownMs
    ) {
      return false;
    }
    storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

export function tryReloadForChunkFailure(options: ChunkReloadOptions = {}): boolean {
  const now = options.now ?? Date.now();
  if (!claimChunkReloadSlot(resolveStorage(options.storage), now, options.cooldownMs)) {
    return false;
  }
  resolveReload(options.reload)();
  return true;
}

export function recoverFromChunkError(error: unknown, options: ChunkReloadOptions = {}): boolean {
  if (!isChunkLoadError(error)) return false;
  return tryReloadForChunkFailure(options);
}

export function handleVitePreloadError(
  event: PreloadEventLike,
  options: ChunkReloadOptions = {},
): boolean {
  const now = options.now ?? Date.now();
  if (!claimChunkReloadSlot(resolveStorage(options.storage), now, options.cooldownMs)) {
    return false;
  }
  event.preventDefault();
  resolveReload(options.reload)();
  return true;
}

export function installVitePreloadRecovery(
  target: PreloadTargetLike,
  options: {
    storage?: StorageLike | null;
    now?: () => number;
    reload?: () => void;
    cooldownMs?: number;
  } = {},
): () => void {
  const listener = (event: PreloadEventLike) => {
    handleVitePreloadError(event, {
      storage: options.storage,
      now: options.now ? options.now() : undefined,
      reload: options.reload,
      cooldownMs: options.cooldownMs,
    });
  };
  target.addEventListener("vite:preloadError", listener);
  return () => target.removeEventListener("vite:preloadError", listener);
}
