import { describe, expect, it, vi } from "vitest";
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_STORAGE_KEY,
  claimChunkReloadSlot,
  handleVitePreloadError,
  installVitePreloadRecovery,
  isChunkLoadError,
  type PreloadEventLike,
  recoverFromChunkError,
  type StorageLike,
} from "../src/lib/chunk-recovery.js";

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}

describe("chunk load recovery", () => {
  it("recognizes browser and Vite dynamic import failures", () => {
    expect(
      isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/a.js")),
    ).toBe(true);
    expect(
      isChunkLoadError(new Error("error loading dynamically imported module: /assets/a.js")),
    ).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/a.css"))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed"))).toBe(true);
    expect(isChunkLoadError({ name: "ChunkLoadError" })).toBe(true);
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it("allows one reload per cooldown window and fails closed without storage", () => {
    const storage = memoryStorage();
    expect(claimChunkReloadSlot(storage, 1_000)).toBe(true);
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe("1000");
    expect(claimChunkReloadSlot(storage, 1_000 + CHUNK_RELOAD_COOLDOWN_MS - 1)).toBe(false);
    expect(claimChunkReloadSlot(storage, 1_000 + CHUNK_RELOAD_COOLDOWN_MS)).toBe(true);
    expect(claimChunkReloadSlot(memoryStorage({ [CHUNK_RELOAD_STORAGE_KEY]: "bad" }), 5_000)).toBe(
      true,
    );
    expect(claimChunkReloadSlot(null, 5_000)).toBe(false);
    expect(
      claimChunkReloadSlot(
        {
          getItem() {
            throw new Error("blocked");
          },
          setItem: vi.fn(),
        },
        5_000,
      ),
    ).toBe(false);
  });

  it("prevents the default preload error and reloads once within the cooldown", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    const first = { preventDefault: vi.fn() } as PreloadEventLike;
    expect(handleVitePreloadError(first, { storage, now: 2_000, reload })).toBe(true);
    expect(first.preventDefault).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);

    const second = { preventDefault: vi.fn() } as PreloadEventLike;
    expect(handleVitePreloadError(second, { storage, now: 2_500, reload })).toBe(false);
    expect(second.preventDefault).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("installs and cleans up the Vite preload error listener", () => {
    const listeners = new Set<(event: PreloadEventLike) => void>();
    const target = {
      addEventListener: (_type: string, listener: (event: PreloadEventLike) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: (event: PreloadEventLike) => void) => {
        listeners.delete(listener);
      },
    };
    const storage = memoryStorage();
    const reload = vi.fn();
    const remove = installVitePreloadRecovery(target, {
      storage,
      now: () => 3_000,
      reload,
    });
    expect(listeners.size).toBe(1);

    const event = { preventDefault: vi.fn() } as PreloadEventLike;
    for (const listener of listeners) listener(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);

    remove();
    expect(listeners.size).toBe(0);
  });

  it("recovers only chunk errors and respects the cooldown", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    expect(recoverFromChunkError(new Error("render bug"), { storage, now: 4_000, reload })).toBe(
      false,
    );
    expect(reload).not.toHaveBeenCalled();
    expect(
      recoverFromChunkError(new Error("Failed to fetch dynamically imported module"), {
        storage,
        now: 4_000,
        reload,
      }),
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(
      recoverFromChunkError(new Error("Failed to fetch dynamically imported module"), {
        storage,
        now: 4_500,
        reload,
      }),
    ).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
