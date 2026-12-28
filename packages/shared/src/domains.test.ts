import { describe, expect, it } from "vitest";
import {
  normalizeDomainInventory,
  normalizeDomainName,
  normalizeDomainSearch,
  parseDomainInventoryText,
} from "./domains.js";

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

describe("normalizeDomainSearch", () => {
  it("normalizes pasted URLs and marks structural changes", () => {
    expect(normalizeDomainSearch(" https://www.baidu.com/path?x=1#top ")).toEqual({
      raw: "https://www.baidu.com/path?x=1#top",
      term: "baidu.com",
      normalized: true,
    });
    expect(normalizeDomainSearch("HTTP://WWW.BAIDU.COM:443/")).toEqual({
      raw: "HTTP://WWW.BAIDU.COM:443/",
      term: "baidu.com",
      normalized: true,
    });
    expect(normalizeDomainSearch("www.baidu.com.")).toEqual({
      raw: "www.baidu.com.",
      term: "baidu.com",
      normalized: true,
    });
  });

  it("keeps ordinary search terms and does not flag case-only changes", () => {
    expect(normalizeDomainSearch("Baidu")).toEqual({
      raw: "Baidu",
      term: "baidu",
      normalized: false,
    });
    expect(normalizeDomainSearch("例子")).toEqual({
      raw: "例子",
      term: "例子",
      normalized: false,
    });
    expect(normalizeDomainSearch("www.com")).toEqual({
      raw: "www.com",
      term: "www.com",
      normalized: false,
    });
  });

  it("falls back to literal lower-case text and ignores blank input", () => {
    expect(normalizeDomainSearch("https://")).toEqual({
      raw: "https://",
      term: "https://",
      normalized: false,
    });
    expect(normalizeDomainSearch("two words")).toEqual({
      raw: "two words",
      term: "two words",
      normalized: false,
    });
    expect(normalizeDomainSearch("   ")).toEqual({
      raw: "",
      term: "",
      normalized: false,
    });
  });
});

describe("normalizeDomainInventory", () => {
  it("normalizes, deduplicates and reports invalid inventory entries", () => {
    expect(normalizeDomainInventory([" Example.COM. ", "example.com", "shop.example.net"])).toEqual(
      {
        domains: ["example.com", "shop.example.net"],
        invalid: [],
      },
    );
    expect(
      normalizeDomainInventory([
        "https://example.com",
        "singlelabel",
        "-bad.example.com",
        "ok.org",
      ]),
    ).toEqual({
      domains: ["ok.org"],
      invalid: ["https://example.com", "singlelabel", "-bad.example.com"],
    });
    expect(parseDomainInventoryText("A.com; b.com, c.com\nA.com | d.com")).toEqual({
      domains: ["a.com", "b.com", "c.com", "d.com"],
      invalid: [],
    });
  });
});
