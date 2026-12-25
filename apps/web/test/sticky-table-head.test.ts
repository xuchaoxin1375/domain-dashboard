import { describe, expect, it } from "vitest";
import { computeStickyTableHeadOffset } from "../src/lib/use-sticky-table-head.js";

describe("computeStickyTableHeadOffset", () => {
  it("keeps the header in flow before it reaches the sticky line", () => {
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: 294,
        scrollBottom: 2534,
        headerHeight: 40,
      }),
    ).toBe(0);
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: 130,
        scrollBottom: 2000,
        headerHeight: 40,
      }),
    ).toBe(0);
  });

  it("moves the header to the sticky line while the table scrolls under it", () => {
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: -5,
        scrollBottom: 2235,
        headerHeight: 40,
      }),
    ).toBe(135);
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: -900,
        scrollBottom: 1340,
        headerHeight: 40,
      }),
    ).toBe(1030);
  });

  it("stops at the table bottom so the header leaves with the table", () => {
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: -80,
        scrollBottom: 60,
        headerHeight: 40,
      }),
    ).toBe(100);
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: 20,
        scrollBottom: 40,
        headerHeight: 40,
      }),
    ).toBe(0);
  });

  it("rounds fractional offsets to keep header text crisp", () => {
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: -5.4,
        scrollBottom: 2000,
        headerHeight: 39.6,
      }),
    ).toBe(135);
  });
});
