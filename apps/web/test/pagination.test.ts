import { describe, expect, it } from "vitest";
import { buildPaginationItems, clampPage } from "../src/lib/pagination.js";

function pages(current: number, total: number) {
  return buildPaginationItems(current, total).map((item) =>
    item.type === "page" ? item.page : `…${item.side}`,
  );
}

describe("table pagination items", () => {
  it("clamps pages to the valid range", () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(11, 10)).toBe(10);
    expect(clampPage(Number.NaN, 10)).toBe(1);
    expect(clampPage(3, 0)).toBe(1);
  });

  it("shows every page when there are at most seven pages", () => {
    expect(pages(1, 1)).toEqual([1]);
    expect(pages(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("keeps first and last pages with middle ellipses", () => {
    expect(pages(1, 31)).toEqual([1, 2, 3, 4, 5, "…end", 31]);
    expect(pages(4, 31)).toEqual([1, 2, 3, 4, 5, "…end", 31]);
    expect(pages(5, 31)).toEqual([1, "…start", 4, 5, 6, "…end", 31]);
    expect(pages(15, 31)).toEqual([1, "…start", 14, 15, 16, "…end", 31]);
    expect(pages(28, 31)).toEqual([1, "…start", 27, 28, 29, 30, 31]);
    expect(pages(31, 31)).toEqual([1, "…start", 27, 28, 29, 30, 31]);
  });

  it("shows a single ellipsis near the edges and never hides a lone page", () => {
    expect(pages(5, 8)).toEqual([1, "…start", 4, 5, 6, 7, 8]);
    expect(pages(4, 8)).toEqual([1, 2, 3, 4, 5, "…end", 8]);
    expect(pages(2, 9)).toEqual([1, 2, 3, 4, 5, "…end", 9]);
  });
});
