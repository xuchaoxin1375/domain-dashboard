import type { DomainMatchResponse, WhoisLookupResult } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  deriveRegistryReferenceCandidate,
  describeRegistryReferenceLocalMatch,
  describeRegistryReferenceRefreshFailure,
  describeRegistryReferenceResult,
  isSuccessfulWhoisReferenceResult,
  REGISTRY_REFERENCE_INVALID_TITLE,
  REGISTRY_REFERENCE_NOT_REGISTERED_TITLE,
  REGISTRY_REFERENCE_REGISTERED_DISCLAIMER,
  REGISTRY_REFERENCE_UNCERTAIN_TITLE,
} from "../src/lib/registry-reference.js";

const FETCHED_AT = "2026-12-26T09:00:00.000Z";

function matchResponse(ids: string[]): DomainMatchResponse {
  return {
    items: ids.map((id) => ({ id })),
    missing: [],
  } as unknown as DomainMatchResponse;
}

function whoisResult(overrides: Partial<WhoisLookupResult> = {}): WhoisLookupResult {
  return {
    domain: "baidu.com",
    status: "registered",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Verisign",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: "376",
    registrarUrl: "https://registrar.example",
    registrarEmail: "support@registrar.example",
    registrarPhone: null,
    registrarAddress: null,
    statuses: ["clientTransferProhibited"],
    statusDetails: [],
    holdStatuses: [],
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:00:00.000Z",
    deletionDate: null,
    transferLock: true,
    nameservers: [],
    nameserverDetails: [],
    dnssec: true,
    dsRecords: [],
    privacyEnabled: false,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: FETCHED_AT,
    durationMs: 120,
    cached: false,
    raw: null,
    ...overrides,
  };
}

describe("deriveRegistryReferenceCandidate", () => {
  it("rejects empty, non-domain, whitespace and overlong queries", () => {
    expect(deriveRegistryReferenceCandidate(undefined)).toBeNull();
    expect(deriveRegistryReferenceCandidate(null)).toBeNull();
    expect(deriveRegistryReferenceCandidate("")).toBeNull();
    expect(deriveRegistryReferenceCandidate("   ")).toBeNull();
    expect(deriveRegistryReferenceCandidate("exam")).toBeNull();
    expect(deriveRegistryReferenceCandidate("not a domain")).toBeNull();
    expect(deriveRegistryReferenceCandidate(`${"a".repeat(301)}.com`)).toBeNull();
  });

  it("normalizes URLs, www, casing and surrounding whitespace", () => {
    expect(deriveRegistryReferenceCandidate("baidu.com")).toEqual({
      input: "baidu.com",
      normalized: "baidu.com",
      transformed: false,
    });
    expect(deriveRegistryReferenceCandidate("  HTTPS://WWW.Baidu.com/path?x=1  ")).toEqual({
      input: "HTTPS://WWW.Baidu.com/path?x=1",
      normalized: "baidu.com",
      transformed: true,
    });
    expect(deriveRegistryReferenceCandidate("WWW.Example.COM")).toEqual({
      input: "WWW.Example.COM",
      normalized: "example.com",
      transformed: true,
    });
  });

  it("keeps invalid-looking domain candidates so the registry can return invalid", () => {
    expect(deriveRegistryReferenceCandidate("bad..com")).toEqual({
      input: "bad..com",
      normalized: "bad..com",
      transformed: false,
    });
    expect(deriveRegistryReferenceCandidate("例子.公司")).toEqual({
      input: "例子.公司",
      normalized: "例子.公司",
      transformed: false,
    });
  });
});

describe("describeRegistryReferenceLocalMatch", () => {
  it("maps pending and error states without claiming the domain is unlisted", () => {
    expect(
      describeRegistryReferenceLocalMatch("baidu.com", "initial", { status: "pending" }),
    ).toEqual({
      kind: "pending",
      domain: "baidu.com",
      message: "正在核对本地收录状态…",
    });

    const error = describeRegistryReferenceLocalMatch("baidu.com", "initial", {
      status: "error",
      errorMessage: "本地服务暂时不可用",
      isFetching: false,
    });
    expect(error).toEqual({
      kind: "error",
      domain: "baidu.com",
      message: "暂时无法核对本地收录状态",
      detail: "本地服务暂时不可用",
      retrying: false,
    });
    if (error.kind === "error") {
      expect(error.message).not.toContain("未收录");
    }
  });

  it("reports the hit count, primary record and hidden-by-view guidance", () => {
    const single = describeRegistryReferenceLocalMatch("baidu.com", "initial", {
      status: "success",
      data: matchResponse(["d-1"]),
    });
    expect(single).toMatchObject({
      kind: "hit",
      count: 1,
      primaryId: "d-1",
      itemIds: ["d-1"],
    });
    if (single.kind === "hit") {
      expect(single.message).toContain("本地已收录（当前搜索/分类/筛选未显示）");
      expect(single.message).toContain("共 1 条本地记录");
    }

    const multiple = describeRegistryReferenceLocalMatch("baidu.com", "result", {
      status: "success",
      data: matchResponse(["d-2", "d-1"]),
    });
    expect(multiple).toMatchObject({
      kind: "hit",
      count: 2,
      primaryId: "d-2",
      itemIds: ["d-2", "d-1"],
    });
    if (multiple.kind === "hit") {
      expect(multiple.message).toBe("本地已收录 baidu.com（2 条记录）");
    }
  });

  it("distinguishes initial and post-result missing wording", () => {
    const initial = describeRegistryReferenceLocalMatch("baidu.com", "initial", {
      status: "success",
      data: matchResponse([]),
    });
    expect(initial.kind).toBe("missing");
    if (initial.kind === "missing") {
      expect(initial.message).toContain("本地列表未收录该域名（按 baidu.com 核对）");
      expect(initial.note).toBe("本地未收录不代表域名未注册。");
    }

    const afterResult = describeRegistryReferenceLocalMatch("baidu.com", "result", {
      status: "success",
      data: matchResponse([]),
    });
    expect(afterResult.kind).toBe("missing");
    if (afterResult.kind === "missing") {
      expect(afterResult.message).toBe(
        "本地列表未收录该域名；本次仅在页面内展示参考，不会写入本地列表",
      );
    }
  });
});

describe("describeRegistryReferenceResult", () => {
  const context = { input: "baidu.com", normalized: "baidu.com" };

  it("maps registered results with disclaimer, refresh and tool-page link", () => {
    const view = describeRegistryReferenceResult(whoisResult(), context);
    expect(view).toMatchObject({
      status: "registered",
      domain: "baidu.com",
      normalizedNotice: null,
      alert: null,
      disclaimer: REGISTRY_REFERENCE_REGISTERED_DISCLAIMER,
      showRefresh: true,
      showWhoisPageLink: true,
      showLocalAssociation: true,
    });
    expect(view.disclaimer).toContain("来自注册局公开数据");
    expect(view.disclaimer).toContain("不会加入本地列表");
    expect(view.announce).toContain("已注册");
  });

  it("explains registry normalization when the result domain differs from input", () => {
    const view = describeRegistryReferenceResult(whoisResult({ domain: "baidu.com" }), {
      input: "sub.baidu.com",
      normalized: "sub.baidu.com",
    });
    expect(view.normalizedNotice).toBe("已按注册局查询口径归一化为 baidu.com");
  });

  it("shows the not-registered warning only for an explicit not_registered result", () => {
    const view = describeRegistryReferenceResult(
      whoisResult({ status: "not_registered" }),
      context,
    );
    expect(view.alert).toMatchObject({
      tone: "warning",
      title: REGISTRY_REFERENCE_NOT_REGISTERED_TITLE,
    });
    expect(view.alert?.body).toContain("可能尚未注册");
    expect(view.alert?.body).toContain("本地搜索无结果不等于未注册");
    expect(view.disclaimer).toBeNull();
    expect(view.showRefresh).toBe(true);
    expect(view.showWhoisPageLink).toBe(true);
    expect(view.showLocalAssociation).toBe(true);

    for (const status of ["registered", "invalid", "timeout", "failed"] as const) {
      const other = describeRegistryReferenceResult(whoisResult({ status }), context);
      expect(other.alert?.title).not.toBe(REGISTRY_REFERENCE_NOT_REGISTERED_TITLE);
    }
  });

  it("keeps timeout and failed results uncertain, with manual retry and no not-registered warning", () => {
    for (const status of ["timeout", "failed"] as const) {
      const view = describeRegistryReferenceResult(whoisResult({ status }), context);
      expect(view.alert).toMatchObject({
        tone: "danger",
        title: REGISTRY_REFERENCE_UNCERTAIN_TITLE,
      });
      expect(view.alert?.body).toContain(status === "timeout" ? "超时" : "失败");
      expect(view.disclaimer).toBeNull();
      expect(view.showRefresh).toBe(true);
      expect(view.showWhoisPageLink).toBe(true);
      expect(view.showLocalAssociation).toBe(true);
      expect(view.announce).not.toContain("未注册");
    }
  });

  it("maps invalid input without retry, tool-page link or local association", () => {
    const view = describeRegistryReferenceResult(
      whoisResult({ status: "invalid", domain: "bad..com", errorCode: "INVALID_DOMAIN" }),
      { input: "bad..com", normalized: "bad..com" },
    );
    expect(view.alert).toMatchObject({
      tone: "warning",
      title: REGISTRY_REFERENCE_INVALID_TITLE,
    });
    expect(view.alert?.title).toContain("未发起注册局网络查询");
    expect(view.alert?.body).not.toContain("未注册");
    expect(view.disclaimer).toBeNull();
    expect(view.showRefresh).toBe(false);
    expect(view.showWhoisPageLink).toBe(false);
    expect(view.showLocalAssociation).toBe(false);
  });
});

describe("registry reference refresh helpers", () => {
  it("treats only registered and not_registered as successful refresh replacements", () => {
    expect(isSuccessfulWhoisReferenceResult({ status: "registered" })).toBe(true);
    expect(isSuccessfulWhoisReferenceResult({ status: "not_registered" })).toBe(true);
    expect(isSuccessfulWhoisReferenceResult({ status: "timeout" })).toBe(false);
    expect(isSuccessfulWhoisReferenceResult({ status: "failed" })).toBe(false);
    expect(isSuccessfulWhoisReferenceResult({ status: "invalid" })).toBe(false);
  });

  it("includes sanitized error text and error code in refresh failure messages", () => {
    expect(
      describeRegistryReferenceRefreshFailure({
        status: "failed",
        errorMessage: "网络或注册局服务异常，请稍后重试。",
        errorCode: "HTTP_ERROR",
      }),
    ).toBe("网络或注册局服务异常，请稍后重试。（错误码：HTTP_ERROR）");
    expect(
      describeRegistryReferenceRefreshFailure({
        status: "timeout",
        errorMessage: null,
        errorCode: null,
      }),
    ).toBe("注册局查询超时");
    expect(
      describeRegistryReferenceRefreshFailure({
        status: "invalid",
        errorMessage: "  ",
        errorCode: "INVALID_DOMAIN",
      }),
    ).toBe("域名输入无效（错误码：INVALID_DOMAIN）");
  });
});
