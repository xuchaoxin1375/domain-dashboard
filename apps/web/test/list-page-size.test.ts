import {
  DEFAULT_LIST_PAGE_SIZE,
  LIST_PAGE_SIZE_OPTIONS,
  type Settings,
} from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  isListPageSize,
  parseListPageSize,
  resolveDefaultListPageSize,
  resolveListPageSize,
} from "../src/lib/list-page-size.js";

function settingsWithPageSize(defaultPageSize: number): Settings {
  return {
    sync: { skipFreshMinutes: 0 },
    domains: { ignoreAuthFailedAccounts: true },
    lists: { defaultPageSize: defaultPageSize as Settings["lists"]["defaultPageSize"] },
    whois: { concurrency: 2 },
    accounts: { directory: "C:/data/accounts", prefillMissingProfileFromConfig: true },
  };
}

describe("list page size helpers", () => {
  it("accepts only the shared page size options", () => {
    expect(LIST_PAGE_SIZE_OPTIONS).toEqual([10, 20, 50, 100]);
    expect(DEFAULT_LIST_PAGE_SIZE).toBe(50);
    for (const size of LIST_PAGE_SIZE_OPTIONS) {
      expect(isListPageSize(size)).toBe(true);
      expect(parseListPageSize(String(size))).toBe(size);
    }
    for (const value of ["", null, undefined, "25", "200", "050", "-10", "abc", "50.5"]) {
      expect(parseListPageSize(value)).toBeUndefined();
    }
    expect(isListPageSize("50")).toBe(false);
    expect(isListPageSize(25)).toBe(false);
  });

  it("resolves the saved default with a 50 fallback", () => {
    expect(resolveDefaultListPageSize(undefined)).toBe(50);
    expect(resolveDefaultListPageSize(settingsWithPageSize(20))).toBe(20);
    expect(
      resolveDefaultListPageSize({ ...settingsWithPageSize(50), lists: undefined } as never),
    ).toBe(50);
    expect(resolveDefaultListPageSize(settingsWithPageSize(25))).toBe(50);
  });

  it("lets a valid explicit page size override the saved default", () => {
    const settings = settingsWithPageSize(20);
    expect(resolveListPageSize("100", settings)).toBe(100);
    expect(resolveListPageSize(null, settings)).toBe(20);
    expect(resolveListPageSize("25", settings)).toBe(20);
    expect(resolveListPageSize("50", undefined)).toBe(50);
  });
});
