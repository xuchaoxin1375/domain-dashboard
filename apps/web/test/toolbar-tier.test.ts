import { describe, expect, it } from "vitest";
import {
  resolveToolbarTier,
  TOOLBAR_MEDIUM_MIN_WIDTH,
  TOOLBAR_WIDE_MIN_WIDTH,
} from "../src/lib/use-toolbar-tier.js";

describe("resolveToolbarTier", () => {
  it("keeps compact actions in the More sheet when the toolbar is narrow", () => {
    expect(resolveToolbarTier(null)).toBe("compact");
    expect(resolveToolbarTier(undefined)).toBe("compact");
    expect(resolveToolbarTier(Number.NaN)).toBe("compact");
    expect(resolveToolbarTier(0)).toBe("compact");
    expect(resolveToolbarTier(TOOLBAR_MEDIUM_MIN_WIDTH - 1)).toBe("compact");
  });

  it("reveals condition filter and display options inline from the medium threshold", () => {
    expect(resolveToolbarTier(TOOLBAR_MEDIUM_MIN_WIDTH)).toBe("medium");
    expect(resolveToolbarTier(TOOLBAR_WIDE_MIN_WIDTH - 1)).toBe("medium");
    expect(resolveToolbarTier(852)).toBe("medium");
  });

  it("reveals the view switch inline from the wide threshold", () => {
    expect(resolveToolbarTier(TOOLBAR_WIDE_MIN_WIDTH)).toBe("wide");
    expect(resolveToolbarTier(932)).toBe("wide");
    expect(resolveToolbarTier(1246)).toBe("wide");
  });

  it("supports page-specific threshold overrides", () => {
    const thresholds = { medium: 700, wide: 980 };
    expect(resolveToolbarTier(699, thresholds)).toBe("compact");
    expect(resolveToolbarTier(700, thresholds)).toBe("medium");
    expect(resolveToolbarTier(979, thresholds)).toBe("medium");
    expect(resolveToolbarTier(980, thresholds)).toBe("wide");
    expect(resolveToolbarTier(Number.NaN, thresholds)).toBe("compact");
  });
});
