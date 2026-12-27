import { describe, expect, it } from "vitest";
import { planToolbarOverflow } from "../src/lib/toolbar-overflow.js";

describe("planToolbarOverflow", () => {
  it("promotes a single action inline when there are no extra sections", () => {
    const action = { id: "select-filtered", label: "全选当前筛选" };
    expect(planToolbarOverflow([action], false)).toEqual({
      inlineItem: action,
      moreItems: [],
      showMore: false,
    });
  });

  it("hides More when there are neither actions nor sections", () => {
    expect(planToolbarOverflow([], false)).toEqual({
      inlineItem: null,
      moreItems: [],
      showMore: false,
    });
  });

  it("keeps multiple actions in the More sheet", () => {
    const items = [{ id: "a" }, { id: "b" }];
    expect(planToolbarOverflow(items, false)).toEqual({
      inlineItem: null,
      moreItems: items,
      showMore: true,
    });
  });

  it("keeps a single action in More when control sections are present", () => {
    const items = [{ id: "select-filtered" }];
    expect(planToolbarOverflow(items, true)).toEqual({
      inlineItem: null,
      moreItems: items,
      showMore: true,
    });
  });

  it("keeps More for sections-only content", () => {
    expect(planToolbarOverflow([], true)).toEqual({
      inlineItem: null,
      moreItems: [],
      showMore: true,
    });
  });
});
