import { describe, expect, it } from "vitest";
import {
  clampPopoverWidth,
  type PopoverWidthConfig,
  parseStoredPopoverWidth,
} from "../src/lib/popover-width.js";

const config: PopoverWidthConfig = {
  storageKey: "test-popover-width",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
};

describe("popover width", () => {
  it("clamps widths to bounds and falls back for invalid input", () => {
    expect(clampPopoverWidth(320, config)).toBe(320);
    expect(clampPopoverWidth(200.4, config)).toBe(280);
    expect(clampPopoverWidth(900, config)).toBe(720);
    expect(clampPopoverWidth(Number.NaN, config)).toBe(320);
  });

  it("parses stored numeric widths with clamping and defaults", () => {
    expect(parseStoredPopoverWidth(null, config)).toBe(320);
    expect(parseStoredPopoverWidth("", config)).toBe(320);
    expect(parseStoredPopoverWidth("not-a-number", config)).toBe(320);
    expect(parseStoredPopoverWidth("420", config)).toBe(420);
    expect(parseStoredPopoverWidth("100", config)).toBe(280);
    expect(parseStoredPopoverWidth("9999", config)).toBe(720);
  });
});
