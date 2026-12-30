import { describe, expect, it } from "vitest";
import {
  ACCOUNTS_SELECTION_STORAGE_KEY,
  DOMAINS_SELECTION_STORAGE_KEY,
  parseStoredSelectionIds,
  readStoredSelectionIds,
  type SelectionStorage,
  WHOIS_HISTORY_SELECTION_STORAGE_KEY,
  WHOIS_RESULT_SELECTION_STORAGE_PREFIX,
  whoisResultSelectionStorageKey,
  writeStoredSelectionIds,
} from "../src/lib/selection-storage.js";

function memoryStorage(
  initial: Record<string, string> = {},
): SelectionStorage & { values: Map<string, string> } {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

describe("selection storage keys", () => {
  it("uses versioned session keys per table and isolates query results by job key", () => {
    expect(DOMAINS_SELECTION_STORAGE_KEY).toBe("domain-dashboard.domains-selection.v1");
    expect(ACCOUNTS_SELECTION_STORAGE_KEY).toBe("domain-dashboard.accounts-selection.v1");
    expect(WHOIS_HISTORY_SELECTION_STORAGE_KEY).toBe("domain-dashboard.whois-history-selection.v1");
    expect(whoisResultSelectionStorageKey("job-a")).toBe(
      `${WHOIS_RESULT_SELECTION_STORAGE_PREFIX}:job-a`,
    );
    expect(whoisResultSelectionStorageKey("job-a")).not.toBe(
      whoisResultSelectionStorageKey("job-b"),
    );
  });
});

describe("parseStoredSelectionIds", () => {
  it("accepts JSON string arrays, trims entries and removes duplicates and blanks", () => {
    expect(parseStoredSelectionIds('["a"," a ","b","","  ",42,null,"b"]')).toEqual(["a", "b"]);
  });

  it("treats missing, malformed and non-array values as empty", () => {
    expect(parseStoredSelectionIds(null)).toEqual([]);
    expect(parseStoredSelectionIds("")).toEqual([]);
    expect(parseStoredSelectionIds("{bad")).toEqual([]);
    expect(parseStoredSelectionIds('{"ids":["a"]}')).toEqual([]);
    expect(parseStoredSelectionIds('"a"')).toEqual([]);
  });
});

describe("selection storage helpers", () => {
  it("reads stored ids and tolerates missing or throwing storage", () => {
    const storage = memoryStorage({ k: '["a","b"]' });
    expect(readStoredSelectionIds("k", storage)).toEqual(["a", "b"]);
    expect(readStoredSelectionIds("missing", storage)).toEqual([]);
    expect(readStoredSelectionIds("k", null)).toEqual([]);
    const throwing: SelectionStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredSelectionIds("k", throwing)).toEqual([]);
  });

  it("writes deduplicated ids and removes the key when the selection is empty", () => {
    const storage = memoryStorage();
    expect(writeStoredSelectionIds("k", ["a", "a", "b"], storage)).toBe(true);
    expect(storage.values.get("k")).toBe('["a","b"]');

    expect(writeStoredSelectionIds("k", [], storage)).toBe(true);
    expect(storage.values.has("k")).toBe(false);

    storage.values.set("other", '["x"]');
    expect(writeStoredSelectionIds("k", new Set(["c"]), storage)).toBe(true);
    expect(storage.values.get("k")).toBe('["c"]');
    expect(storage.values.get("other")).toBe('["x"]');
  });

  it("reports storage write failures without throwing", () => {
    const throwing: SelectionStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(writeStoredSelectionIds("k", ["a"], throwing)).toBe(false);
    expect(writeStoredSelectionIds("k", [], throwing)).toBe(false);
    expect(writeStoredSelectionIds("k", ["a"], null)).toBe(false);
  });
});
