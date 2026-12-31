import { describe, expect, it } from "vitest";
import {
  describeSelectionScopeEffects,
  invertSelectionIds,
  partitionSelection,
  remainingSelectionCount,
  removeSelectionIds,
  replaceSelectionIds,
  retainSelectionIds,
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

describe("retainSelectionIds", () => {
  it("keeps only ids that still exist without mutating the input", () => {
    const selected = new Set(["a", "b", "missing"]);
    const next = retainSelectionIds(selected, new Set(["a", "b", "other"]));
    expect([...next]).toEqual(["a", "b"]);
    expect([...selected]).toEqual(["a", "b", "missing"]);
  });

  it("returns an empty set when nothing exists", () => {
    expect([...retainSelectionIds(new Set(["a"]), new Set())]).toEqual([]);
  });
});

describe("removeSelectionIds", () => {
  it("removes confirmed missing ids and preserves other selections", () => {
    const selected = new Set(["a", "b", "c"]);
    const next = removeSelectionIds(selected, new Set(["b", "missing"]));
    expect([...next]).toEqual(["a", "c"]);
    expect([...selected]).toEqual(["a", "b", "c"]);
  });

  it("returns a copy with all ids when nothing is removed", () => {
    const selected = new Set(["a"]);
    const next = removeSelectionIds(selected, new Set());
    expect([...next]).toEqual(["a"]);
    expect(next).not.toBe(selected);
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

describe("partitionSelection", () => {
  it("splits selected ids into current-scope participants and outside selections", () => {
    expect(partitionSelection(new Set(["a", "c", "outside"]), ["a", "b", "c"])).toEqual({
      inScope: ["a", "c"],
      outside: ["outside"],
    });
  });

  it("returns empty in-scope list while preserving outside selections", () => {
    expect(partitionSelection(new Set(["outside"]), ["a", "b"])).toEqual({
      inScope: [],
      outside: ["outside"],
    });
    expect(partitionSelection(new Set<string>(), ["a"])).toEqual({ inScope: [], outside: [] });
  });
});

describe("describeSelectionScopeEffects", () => {
  it("describes partial selection with explicit flipped counts", () => {
    expect(
      describeSelectionScopeEffects({
        filteredCount: 2082,
        selectedInFilter: 3,
        allFilteredSelected: false,
        pageCount: 10,
        selectedOnPage: 3,
        selectedOutside: 0,
      }),
    ).toEqual({
      toggleFiltered: "筛选内已选 3 条，将新增选中 2079 条",
      invertPage: "本页已选 3 条：取消 3 条，选中其余 7 条",
      invertFiltered: "筛选内已选 3 条：取消 3 条，选中其余 2079 条",
      invertAll: "扣除已选 3 条，选中其余 2079 条",
      selectOnlyFiltered: "将移除筛选外已选 0 条",
    });
    expect(remainingSelectionCount(2082, 10)).toBe(2072);
    expect(remainingSelectionCount(0, 10)).toBe(0);
    expect(remainingSelectionCount(10, 10)).toBe(0);
  });

  it("describes unselected, fully selected and select-only states", () => {
    expect(
      describeSelectionScopeEffects({
        filteredCount: 10,
        selectedInFilter: 0,
        allFilteredSelected: false,
        pageCount: 10,
        selectedOnPage: 0,
        selectedOutside: 0,
      }),
    ).toEqual({
      toggleFiltered: "筛选内已选 0 条，将新增选中 10 条",
      invertPage: "本页已选 0 条：将选中全部 10 条",
      invertFiltered: "筛选内已选 0 条：将选中全部 10 条",
      invertAll: "扣除已选 0 条，选中其余 10 条",
      selectOnlyFiltered: "将移除筛选外已选 0 条",
    });
    expect(
      describeSelectionScopeEffects({
        filteredCount: 5,
        selectedInFilter: 5,
        allFilteredSelected: true,
        pageCount: 5,
        selectedOnPage: 5,
        selectedOutside: 2,
      }),
    ).toEqual({
      toggleFiltered: "筛选内已选 5 条，将全部取消",
      invertPage: "本页已选 5 条：将全部取消",
      invertFiltered: "筛选内已选 5 条：将全部取消",
      invertAll: "扣除已选 5 条，选中其余 0 条",
      selectOnlyFiltered: "将移除筛选外已选 2 条",
    });
  });

  it("clamps inconsistent counts for display while keeping scope totals", () => {
    expect(
      describeSelectionScopeEffects({
        filteredCount: 4,
        selectedInFilter: 9,
        allFilteredSelected: false,
        pageCount: 3,
        selectedOnPage: -1,
        selectedOutside: 0,
      }),
    ).toMatchObject({
      toggleFiltered: "筛选内已选 4 条，将新增选中 0 条",
      invertPage: "本页已选 0 条：将选中全部 3 条",
      invertFiltered: "筛选内已选 4 条：将全部取消",
      invertAll: "扣除已选 4 条，选中其余 0 条",
    });
  });
});
