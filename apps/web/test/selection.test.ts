import { describe, expect, it } from "vitest";
import { invertSelectionIds } from "../src/lib/selection.js";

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
