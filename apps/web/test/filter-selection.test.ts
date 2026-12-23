import { describe, expect, it } from "vitest";
import { applyFilterSelection } from "../src/lib/filter-selection.js";

describe("filter option bulk selection", () => {
  it("selects only visible options while preserving hidden selections", () => {
    expect(applyFilterSelection(["hidden"], ["a", "b"], "select")).toEqual(["hidden", "a", "b"]);
    expect(applyFilterSelection(["a"], ["a", "b"], "select")).toEqual(["a", "b"]);
  });

  it("deselects only visible options while preserving hidden selections", () => {
    expect(applyFilterSelection(["hidden", "a", "b"], ["a", "b"], "deselect")).toEqual(["hidden"]);
  });

  it("inverts only visible options while preserving hidden selections", () => {
    expect(applyFilterSelection(["hidden", "a"], ["a", "b"], "invert")).toEqual(["hidden", "b"]);
    expect(applyFilterSelection(["hidden"], ["a", "b"], "invert")).toEqual(["hidden", "a", "b"]);
  });

  it("keeps the current selection when there are no visible options", () => {
    expect(applyFilterSelection(["a"], [], "invert")).toEqual(["a"]);
    expect(applyFilterSelection(["a"], [], "select")).toEqual(["a"]);
    expect(applyFilterSelection(["a"], [], "deselect")).toEqual(["a"]);
  });
});
