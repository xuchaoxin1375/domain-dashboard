import { describe, expect, it } from "vitest";
import {
  accountProfileCellDisplay,
  PREFILLED_PROFILE_HINT,
} from "../src/lib/account-profile-display.js";

describe("account profile cell source display", () => {
  it("marks config-sourced non-null values as prefilled with an accessible hint", () => {
    expect(accountProfileCellDisplay("owner@example.com", "config")).toEqual({
      prefilled: true,
      title: `owner@example.com（${PREFILLED_PROFILE_HINT}）`,
      ariaLabel: `owner@example.com（${PREFILLED_PROFILE_HINT}）`,
    });
  });

  it("keeps API-sourced, historical and missing values normal", () => {
    expect(accountProfileCellDisplay("owner@example.com", "api")).toEqual({
      prefilled: false,
      title: "owner@example.com",
      ariaLabel: undefined,
    });
    expect(accountProfileCellDisplay("legacy@example.com", null)).toEqual({
      prefilled: false,
      title: "legacy@example.com",
      ariaLabel: undefined,
    });
    expect(accountProfileCellDisplay(null, "config")).toEqual({
      prefilled: false,
      title: undefined,
      ariaLabel: undefined,
    });
  });
});
