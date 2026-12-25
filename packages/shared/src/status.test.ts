import { describe, expect, it } from "vitest";
import {
  DATA_STALE_STATUS,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  DOMAIN_BUCKET_LABELS,
  DOMAIN_DISPLAY_STATUS_LABELS,
  isAutoRenewKnown,
  isNameserversKnown,
  NORMALIZED_STATUSES,
  PROVIDER_AUTO_RENEW_KNOWN,
  PROVIDER_LOCK_KNOWN,
  PROVIDER_NAMESERVER_LIMITS,
  PROVIDERS,
  resolveDomainAccountDisplayStatus,
  resolveDomainDisplayStatus,
  STATUS_LABELS,
} from "./status.js";

describe("shared status contract", () => {
  it("keeps a label for every normalized status", () => {
    for (const status of NORMALIZED_STATUSES) {
      expect(STATUS_LABELS[status]).toBeTruthy();
      expect(DOMAIN_DISPLAY_STATUS_LABELS[status]).toBe(STATUS_LABELS[status]);
    }
    expect(STATUS_LABELS.suspended).toBe("被停止解析");
    expect(DOMAIN_DISPLAY_STATUS_LABELS[DATA_STALE_STATUS]).toBe("数据过期");
    expect(DOMAIN_BUCKET_LABELS.active).toBe("活跃账号");
    expect(DOMAIN_BUCKET_LABELS.account_blocked).toBe("账号认证失败");
  });

  it("keeps the target registrars and Wix field constraints", () => {
    expect(PROVIDERS).toEqual([
      "spaceship",
      "hostinger",
      "openprovider",
      "namesilo",
      "wix",
      "ultahost",
      "dynadot",
      "westcn",
      "truehost",
    ]);
    expect(PROVIDER_AUTO_RENEW_KNOWN.wix).toBe(true);
    expect(PROVIDER_LOCK_KNOWN.wix).toBe(false);
    expect(PROVIDER_NAMESERVER_LIMITS.wix).toEqual({ min: 2, max: 2 });
    expect(PROVIDER_AUTO_RENEW_KNOWN.ultahost).toBe(true);
    expect(PROVIDER_LOCK_KNOWN.ultahost).toBe(false);
    expect(PROVIDER_NAMESERVER_LIMITS.ultahost).toEqual({ min: 2, max: 5 });
    expect(PROVIDER_AUTO_RENEW_KNOWN.dynadot).toBe(true);
    expect(PROVIDER_LOCK_KNOWN.dynadot).toBe(true);
    expect(PROVIDER_NAMESERVER_LIMITS.dynadot).toEqual({ min: 2, max: 6 });
    expect(isAutoRenewKnown("wix", {})).toBe(true);
    expect(isAutoRenewKnown("wix", { autoRenewKnown: false })).toBe(false);
    expect(isAutoRenewKnown("hostinger", { autoRenewKnown: true })).toBe(true);
    expect(isAutoRenewKnown("hostinger", undefined)).toBe(false);
    expect(isNameserversKnown(undefined)).toBe(true);
    expect(isNameserversKnown({})).toBe(true);
    expect(isNameserversKnown({ nameserversKnown: true })).toBe(true);
    expect(isNameserversKnown({ nameserversKnown: false })).toBe(false);
  });

  it("replaces active with data_stale only when the account is blocked", () => {
    expect(resolveDomainDisplayStatus("active", true)).toBe("data_stale");
    expect(resolveDomainDisplayStatus("active", false)).toBe("active");
  });

  it("keeps abnormal statuses visible for blocked accounts", () => {
    for (const status of NORMALIZED_STATUSES) {
      if (status === "active") continue;
      expect(resolveDomainDisplayStatus(status, true)).toBe(status);
    }
  });

  it("derives a separate account status badge", () => {
    expect(DOMAIN_ACCOUNT_DISPLAY_STATUSES).toEqual(["normal", "auth_failed", "error", "unknown"]);
    expect(DOMAIN_ACCOUNT_STATUS_LABELS).toEqual({
      normal: "正常",
      auth_failed: "认证失败",
      error: "需要处理",
      unknown: "未检查",
    });
    expect(resolveDomainAccountDisplayStatus("connected", false)).toBe("normal");
    expect(resolveDomainAccountDisplayStatus("error", true)).toBe("auth_failed");
    expect(resolveDomainAccountDisplayStatus("error", false)).toBe("error");
    expect(resolveDomainAccountDisplayStatus("unknown", false)).toBe("unknown");
  });
});
