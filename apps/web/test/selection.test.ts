import { describe, expect, it } from "vitest";
import {
  invertSelectionIds,
  replaceSelectionIds,
  summarizeSelection,
  toggleSelectionIds,
} from "../src/lib/selection.js";

describe("invertSelectionIds", () => {
  it("selects all page ids when nothing is selected", () => {
    expect([...invertSelectionIds(new Set<string>(), ["a", "b", "c"])]).toEqual(["a", "b", "c"]);
  });

  it("inverts only page ids and keeps selections from other pages", () => {
    const selected = new Set(["a", "off-page"]);
    expect([...invertSelectionIds(selected, ["a", "b", "c"])]).toEqual(["off-page", "b", "c"]);
  });

  it("deselects the current page when the page is fully selected and keeps off-page selections", () => {
    expect([...invertSelectionIds(new Set(["a", "b", "off-page"]), ["a", "b"])]).toEqual([
      "off-page",
    ]);
  });

  it("returns an empty set when all selected items are on the current page", () => {
    expect([...invertSelectionIds(new Set(["a", "b"]), ["a", "b"])]).toEqual([]);
  });

  it("does not mutate the input set and leaves selection unchanged for an empty page", () => {
    const selected = new Set(["off-page"]);
    const next = invertSelectionIds(selected, []);
    expect([...next]).toEqual(["off-page"]);
    expect(next).not.toBe(selected);
  });
});

describe("toggleSelectionIds", () => {
  it("adds all target ids when target is partially selected and keeps outside selections", () => {
    const selected = new Set(["a", "outside"]);
    expect([...toggleSelectionIds(selected, ["a", "b", "c"])]).toEqual(["a", "outside", "b", "c"]);
  });

  it("removes target ids only when the whole target is selected", () => {
    const selected = new Set(["a", "b", "outside"]);
    expect([...toggleSelectionIds(selected, ["a", "b"])]).toEqual(["outside"]);
  });

  it("returns a new set for empty target ids without mutating the input", () => {
    const selected = new Set(["a"]);
    const next = toggleSelectionIds(selected, []);
    expect([...next]).toEqual(["a"]);
    expect(next).not.toBe(selected);
    expect([...selected]).toEqual(["a"]);
  });
});

describe("replaceSelectionIds", () => {
  it("replaces the selected set with target ids", () => {
    expect([...replaceSelectionIds(["a", "b"])]).toEqual(["a", "b"]);
    expect([...replaceSelectionIds([])]).toEqual([]);
  });
});

describe("summarizeSelection", () => {
  it("counts in-filter/outside selections and all-filtered state", () => {
    const selected = new Set(["a", "c", "outside"]);
    expect(summarizeSelection(selected, ["a", "b", "c"])).toEqual({
      total: 3,
      inFilter: 2,
      outside: 1,
      allFilteredSelected: false,
    });
  });

  it("reports all filtered selected while keeping outside selections visible", () => {
    const selected = new Set(["a", "b", "outside"]);
    expect(summarizeSelection(selected, ["a", "b"])).toEqual({
      total: 3,
      inFilter: 2,
      outside: 1,
      allFilteredSelected: true,
    });
  });

  it("treats an empty filtered result as not all selected", () => {
    expect(summarizeSelection(new Set(["outside"]), [])).toEqual({
      total: 1,
      inFilter: 0,
      outside: 1,
      allFilteredSelected: false,
    });
  });
});
