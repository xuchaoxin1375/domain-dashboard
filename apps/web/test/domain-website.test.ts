import { describe, expect, it } from "vitest";
import { domainWebsiteUrl } from "../src/lib/domain-website.js";

describe("domainWebsiteUrl", () => {
  it("builds HTTPS URLs while keeping www and subdomains", () => {
    expect(domainWebsiteUrl("example.com")).toBe("https://example.com/");
    expect(domainWebsiteUrl("www.example.com")).toBe("https://www.example.com/");
    expect(domainWebsiteUrl("api.sub.example.com")).toBe("https://api.sub.example.com/");
    expect(domainWebsiteUrl("Example.COM.")).toBe("https://example.com/");
    expect(domainWebsiteUrl("例子.测试")).toBe("https://xn--fsqu00a.xn--0zwm56d/");
  });

  it("rejects non-host values and unsafe schemes", () => {
    for (const value of [
      "",
      "   ",
      "localhost",
      "example.com/path",
      "https://example.com",
      "http://example.com",
      "javascript:alert(1)",
      "example.com:8080",
      "user@example.com",
      "two words.example.com",
      "-bad.example.com",
      "bad-.example.com",
      "example..com",
    ]) {
      expect(domainWebsiteUrl(value), value).toBeNull();
    }
  });
});
