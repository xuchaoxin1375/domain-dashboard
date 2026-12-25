import { describe, expect, it } from "vitest";
import {
  computeStickyTableHeadOffset,
  supportsSingleAxisScrollContainers,
} from "../src/lib/use-sticky-table-head.js";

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

  it("keeps fractional offsets for smooth fallback tracking instead of snapping to whole pixels", () => {
    expect(
      computeStickyTableHeadOffset({
        stickyTop: 130,
        scrollTop: -5.4,
        scrollBottom: 2000,
        headerHeight: 39.6,
      }),
    ).toBeCloseTo(135.4, 5);
  });
});

describe("supportsSingleAxisScrollContainers", () => {
  it("detects the named feature through CSS.supports", () => {
    const queries: string[] = [];
    const supported = supportsSingleAxisScrollContainers({
      supports: (conditionText: string) => {
        queries.push(conditionText);
        return conditionText === "named-feature(single-axis-scroll-container)";
      },
    });
    expect(supported).toBe(true);
    expect(queries).toEqual(["named-feature(single-axis-scroll-container)"]);
  });

  it("fails closed when the probe is unavailable or throws", () => {
    expect(supportsSingleAxisScrollContainers({})).toBe(false);
    expect(supportsSingleAxisScrollContainers({ supports: () => false })).toBe(false);
    expect(
      supportsSingleAxisScrollContainers({
        supports: () => {
          throw new Error("unsupported query");
        },
      }),
    ).toBe(false);
  });
});
