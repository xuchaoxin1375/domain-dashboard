import { describe, expect, it } from "vitest";
import { normalizeDomainName } from "./domains.js";

describe("normalizeDomainName", () => {
  it("normalizes common pasted forms", () => {
    expect(normalizeDomainName(" HTTPS://Example.COM./path?x=1 ")).toBe("example.com");
    expect(normalizeDomainName("example.com:8443")).toBe("example.com");
    expect(normalizeDomainName('"example.net."')).toBe("example.net");
    expect(normalizeDomainName("//example.org/a#section")).toBe("example.org");
    expect(normalizeDomainName("例子.测试")).toBe("例子.测试");
  });

  it("rejects empty or malformed entries", () => {
    expect(normalizeDomainName("  ")).toBeNull();
    expect(normalizeDomainName("https://")).toBeNull();
    expect(normalizeDomainName("two words")).toBeNull();
    expect(normalizeDomainName(`${"a".repeat(254)}.com`)).toBeNull();
  });
});
