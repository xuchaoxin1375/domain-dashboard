import { describe, expect, it } from "vitest";
import {
  type ColumnFilterOption,
  filterOptionCountsAvailable,
  filterOptionIdsByCount,
  filterVisibleFilterOptions,
  selectableFilterOptions,
  sortFilterOptions,
} from "../src/lib/filter-option-utils.js";

const OPTIONS: ColumnFilterOption[] = [
  { id: "b", label: "Beta", count: 2 },
  { id: "a", label: "Alpha", count: 1 },
  { id: "c", label: "Alpha", count: 2 },
  { id: "d", label: "Disabled", count: 5, disabled: true },
  { id: "e", label: "Zero", count: 0 },
];

describe("filter option query and sorting", () => {
  it("filters by label or id case-insensitively while preserving order", () => {
    expect(filterVisibleFilterOptions(OPTIONS, "alpha").map((option) => option.id)).toEqual([
      "a",
      "c",
    ]);
    expect(filterVisibleFilterOptions(OPTIONS, "C").map((option) => option.id)).toEqual(["c"]);
    expect(filterVisibleFilterOptions(OPTIONS, "  ").map((option) => option.id)).toEqual([
      "b",
      "a",
      "c",
      "d",
      "e",
    ]);
  });

  it("keeps the exact incoming order when no option sort is selected", () => {
    expect(sortFilterOptions(OPTIONS, null).map((option) => option.id)).toEqual([
      "b",
      "a",
      "c",
      "d",
      "e",
    ]);
  });

  it("sorts by name and toggles direction with stable label/id tie-breaks", () => {
    expect(
      sortFilterOptions(OPTIONS, { field: "name", dir: "asc" }).map((option) => option.id),
    ).toEqual(["a", "c", "b", "d", "e"]);
    expect(
      sortFilterOptions(OPTIONS, { field: "name", dir: "desc" }).map((option) => option.id),
    ).toEqual(["e", "d", "b", "a", "c"]);
  });

  it("sorts by count with label/id tie-breaks and does not mutate the input", () => {
    const input = [...OPTIONS];
    expect(
      sortFilterOptions(input, { field: "count", dir: "desc" }).map((option) => option.id),
    ).toEqual(["d", "c", "b", "a", "e"]);
    expect(
      sortFilterOptions(input, { field: "count", dir: "asc" }).map((option) => option.id),
    ).toEqual(["e", "a", "c", "b", "d"]);
    expect(input.map((option) => option.id)).toEqual(["b", "a", "c", "d", "e"]);
  });
});

describe("filter option bulk helpers", () => {
  it("detects available counts only when every option has a finite non-negative count", () => {
    expect(filterOptionCountsAvailable(OPTIONS)).toBe(true);
    expect(filterOptionCountsAvailable([])).toBe(false);
    expect(filterOptionCountsAvailable([{ count: 1 }, { count: undefined }])).toBe(false);
    expect(filterOptionCountsAvailable([{ count: -1 }])).toBe(false);
  });

  it("excludes disabled options from selectable and count bulk actions", () => {
    expect(selectableFilterOptions(OPTIONS).map((option) => option.id)).toEqual([
      "b",
      "a",
      "c",
      "e",
    ]);
    expect(filterOptionIdsByCount(OPTIONS, "duplicates")).toEqual(["b", "c"]);
    expect(filterOptionIdsByCount(OPTIONS, "uniques")).toEqual(["a"]);
  });
});
