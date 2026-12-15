import { describe, expect, it } from "vitest";
import {
  ACCOUNT_BLOCKED_STATUS,
  DOMAIN_DISPLAY_STATUS_LABELS,
  NORMALIZED_STATUSES,
  PROVIDERS,
  resolveDomainDisplayStatus,
  STATUS_LABELS,
} from "./status.js";

describe("shared status contract", () => {
  it("keeps a label for every normalized status", () => {
    for (const status of NORMALIZED_STATUSES) {
      expect(STATUS_LABELS[status]).toBeTruthy();
    }
    expect(DOMAIN_DISPLAY_STATUS_LABELS[ACCOUNT_BLOCKED_STATUS]).toBe("所属账号被封");
  });

  it("keeps the five target registrars", () => {
    expect(PROVIDERS).toEqual(["spaceship", "hostinger", "openprovider", "westcn", "truehost"]);
  });

  it("replaces active with account_blocked only when the account is blocked", () => {
    expect(resolveDomainDisplayStatus("active", true)).toBe("account_blocked");
    expect(resolveDomainDisplayStatus("active", false)).toBe("active");
  });

  it("keeps abnormal statuses visible for blocked accounts", () => {
    for (const status of NORMALIZED_STATUSES) {
      if (status === "active") continue;
      expect(resolveDomainDisplayStatus(status, true)).toBe(status);
    }
  });
});
