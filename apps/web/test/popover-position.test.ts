import { describe, expect, it } from "vitest";
import { computeAnchoredPopoverHorizontal } from "../src/lib/popover-position.js";

const base = {
  anchorLeft: 420,
  containerLeft: 280,
  containerWidth: 560,
  isNarrow: false,
  maxWidth: 360,
  margin: 12,
  narrowInset: 8,
  viewportWidth: 1280,
  rightBoundary: 1280,
};

describe("computeAnchoredPopoverHorizontal", () => {
  it("aligns the left edge to the trigger when it fits", () => {
    expect(computeAnchoredPopoverHorizontal(base)).toEqual({ left: 420, width: 360 });
  });

  it("clamps to the viewport when the trigger is near the right edge", () => {
    expect(computeAnchoredPopoverHorizontal({ ...base, anchorLeft: 1180 })).toEqual({
      left: 908,
      width: 360,
    });
  });

  it("moves the panel left instead of crossing a pushed drawer boundary", () => {
    expect(
      computeAnchoredPopoverHorizontal({
        ...base,
        viewportWidth: 1200,
        rightBoundary: 840,
        anchorLeft: 700,
      }),
    ).toEqual({ left: 468, width: 360 });
  });

  it("keeps the 520px filter panel inside the main area next to a pushed drawer", () => {
    expect(
      computeAnchoredPopoverHorizontal({
        ...base,
        maxWidth: 520,
        viewportWidth: 1200,
        rightBoundary: 840,
        anchorLeft: 760,
      }),
    ).toEqual({ left: 308, width: 520 });
  });

  it("shrinks the panel when the bounded area is narrower than maxWidth", () => {
    expect(
      computeAnchoredPopoverHorizontal({
        ...base,
        maxWidth: 520,
        viewportWidth: 1200,
        rightBoundary: 420,
        anchorLeft: 360,
      }),
    ).toEqual({ left: 12, width: 396 });
  });

  it("keeps the narrow layout relative to the toolbar card", () => {
    expect(
      computeAnchoredPopoverHorizontal({
        ...base,
        isNarrow: true,
        viewportWidth: 390,
        containerLeft: 16,
        containerWidth: 358,
        rightBoundary: 390,
      }),
    ).toEqual({ left: 24, width: 342 });
  });

  it("keeps the panel inside a dialog body with explicit left and right bounds", () => {
    expect(
      computeAnchoredPopoverHorizontal({
        ...base,
        anchorLeft: 1180,
        leftBoundary: 48,
        rightBoundary: 1228, // 1220 right limit + margin
      }),
    ).toEqual({ left: 856, width: 360 });
  });

  it("falls back to the right side of the boundary without an anchor", () => {
    expect(
      computeAnchoredPopoverHorizontal({ ...base, anchorLeft: null, rightBoundary: 840 }),
    ).toEqual({ left: 468, width: 360 });
  });
});
