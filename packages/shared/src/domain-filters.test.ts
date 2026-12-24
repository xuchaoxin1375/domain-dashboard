import { describe, expect, it } from "vitest";
import {
  domainFacetsResponseSchema,
  domainFilterQuerySchema,
  domainListQuerySchema,
  exportQuerySchema,
} from "./schemas.js";

describe("domain multi-value filter query", () => {
  it("accepts legacy single values and repeated values as arrays", () => {
    expect(domainListQuerySchema.parse({ status: "active" })).toMatchObject({
      status: ["active"],
    });
    expect(
      domainListQuerySchema.parse({
        status: ["active", "expiring"],
        provider: ["spaceship", "hostinger"],
        accountId: ["account-a", "account-b"],
        accountDisplayStatus: ["normal", "error"],
        expiry: ["7d", "expired"],
      }),
    ).toMatchObject({
      status: ["active", "expiring"],
      provider: ["spaceship", "hostinger"],
      accountId: ["account-a", "account-b"],
      accountDisplayStatus: ["normal", "error"],
      expiry: ["7d", "expired"],
    });
  });

  it("deduplicates values and ignores empty entries and expiry=all", () => {
    const parsed = domainListQuerySchema.parse({
      status: ["active", "active", ""],
      expiry: ["all", "7d", "7d"],
    });
    expect(parsed.status).toEqual(["active"]);
    expect(parsed.expiry).toEqual(["7d"]);
    expect(domainListQuerySchema.parse({ expiry: "all" }).expiry).toBeUndefined();
    expect(domainListQuerySchema.parse({ status: "" }).status).toBeUndefined();
  });

  it("rejects invalid enum values with a validation error", () => {
    expect(domainListQuerySchema.safeParse({ status: ["active", "nope"] }).success).toBe(false);
    expect(domainListQuerySchema.safeParse({ provider: "not-a-provider" }).success).toBe(false);
    expect(domainListQuerySchema.safeParse({ expiry: ["7d", "tomorrow"] }).success).toBe(false);
  });

  it("keeps export and facet query schemas on the same multi-value shape", () => {
    expect(exportQuerySchema.parse({ status: ["active", "expired"] }).status).toEqual([
      "active",
      "expired",
    ]);
    expect(domainFilterQuerySchema.parse({ accountId: ["a", "b"] }).accountId).toEqual(["a", "b"]);
  });

  it("parses condition/match query layers strictly and shares them with export", () => {
    const parsed = domainListQuerySchema.parse({
      condition: ["domain:contains:example", "status:equals:active", "account:equals:account-1"],
      match: "any",
    });
    expect(parsed.condition).toEqual([
      "domain:contains:example",
      "status:equals:active",
      "account:equals:account-1",
    ]);
    expect(parsed.match).toBe("any");
    expect(domainFilterQuerySchema.parse({ condition: "expiry:equals:7d" }).condition).toEqual([
      "expiry:equals:7d",
    ]);
    expect(
      exportQuerySchema.parse({ condition: ["provider:equals:spaceship"], match: "all" }),
    ).toMatchObject({
      condition: ["provider:equals:spaceship"],
      match: "all",
    });

    expect(domainListQuerySchema.safeParse({ condition: ["bogus:equals:x"] }).success).toBe(false);
    expect(domainListQuerySchema.safeParse({ condition: ["status:equals:bogus"] }).success).toBe(
      false,
    );
    expect(domainListQuerySchema.safeParse({ condition: ["domain:contains:"] }).success).toBe(
      false,
    );
    expect(
      domainListQuerySchema.safeParse({
        condition: Array.from({ length: 6 }, (_, index) => `domain:contains:d${index}`),
      }).success,
    ).toBe(false);
    expect(
      domainListQuerySchema.safeParse({
        condition: "domain:contains:example",
        match: "bogus",
      }).success,
    ).toBe(false);
  });
});

describe("domain facets response", () => {
  it("parses counts for every filterable column", () => {
    const parsed = domainFacetsResponseSchema.parse({
      provider: [{ value: "spaceship", count: 2 }],
      accountId: [{ value: "account-a", count: 3 }],
      accountDisplayStatus: [{ value: "normal", count: 3 }],
      status: [{ value: "active", count: 3 }],
      expiry: [
        { value: "7d", count: 1 },
        { value: "expired", count: 0 },
      ],
    });
    expect(parsed.status[0]).toEqual({ value: "active", count: 3 });
  });
});
