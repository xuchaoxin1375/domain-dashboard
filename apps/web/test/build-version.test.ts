import { describe, expect, it } from "vitest";
import { isWebBuildOutdated, readPageWebBuildId } from "../src/lib/build-version.js";

function fakeDocument(content: string | null) {
  return {
    querySelector(selector: string) {
      if (selector !== 'meta[name="web-build-id"]' || content === null) return null;
      return { getAttribute: (name: string) => (name === "content" ? content : null) };
    },
  };
}

describe("web build version helpers", () => {
  it("reads the current page build id from metadata", () => {
    expect(readPageWebBuildId(fakeDocument("  build-abc123  "))).toBe("build-abc123");
    expect(readPageWebBuildId(fakeDocument("   "))).toBeNull();
    expect(readPageWebBuildId(fakeDocument(null))).toBeNull();
    expect(readPageWebBuildId(null)).toBeNull();
  });

  it("only reports outdated when both build ids exist and differ", () => {
    expect(isWebBuildOutdated("build-a", "build-b")).toBe(true);
    expect(isWebBuildOutdated("build-a", "build-a")).toBe(false);
    expect(isWebBuildOutdated("build-a", null)).toBe(false);
    expect(isWebBuildOutdated("build-a", undefined)).toBe(false);
    expect(isWebBuildOutdated(null, "build-b")).toBe(false);
  });
});
