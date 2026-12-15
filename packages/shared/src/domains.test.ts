import { describe, expect, it } from "vitest";
import { normalizeDomainName } from "./domains.js";

describe("normalizeDomainName", () => {
  it("normalizes common pasted and imported forms", () => {
    expect(normalizeDomainName(" HTTPS://Example.COM./path?x=1 ")).toBe("example.com");
    expect(normalizeDomainName("https://www.example.com/path#section")).toBe("example.com");
    expect(normalizeDomainName("WWW.Example.NET")).toBe("example.net");
    expect(normalizeDomainName("\texample.org\t")).toBe("example.org");
    expect(normalizeDomainName("example.com:8443")).toBe("example.com");
    expect(normalizeDomainName('"example.net."')).toBe("example.net");
    expect(normalizeDomainName("//example.org/a#section")).toBe("example.org");
    expect(normalizeDomainName("例子.测试")).toBe("例子.测试");
  });

  it("keeps single-label www names and deeper subdomains intact", () => {
    expect(normalizeDomainName("www.com")).toBe("www.com");
    expect(normalizeDomainName("www.sub.example.com")).toBe("sub.example.com");
  });

  it("rejects empty or malformed entries", () => {
    expect(normalizeDomainName("  ")).toBeNull();
    expect(normalizeDomainName("https://")).toBeNull();
    expect(normalizeDomainName("two words")).toBeNull();
    expect(normalizeDomainName(`${"a".repeat(254)}.com`)).toBeNull();
  });
});
