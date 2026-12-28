import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { invalidateAccountConfigQueries } from "../src/api/queries.js";

describe("invalidateAccountConfigQueries", () => {
  it("invalidates the account, domain, facets, stats and import-list queries", () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    invalidateAccountConfigQueries(queryClient);

    expect(invalidateQueries.mock.calls.map(([filters]) => filters)).toEqual([
      { queryKey: ["accounts"] },
      { queryKey: ["domains"] },
      { queryKey: ["domain-facets"] },
      { queryKey: ["stats"] },
      { queryKey: ["domain"] },
      { queryKey: ["account-import-list"] },
    ]);
  });
});
