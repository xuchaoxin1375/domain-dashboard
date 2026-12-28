import type { OperationItem } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  parseNameserverChangeLocationState,
  retryableDomainIds,
} from "../src/lib/nameserver-change.js";

function item(overrides: Partial<OperationItem>): OperationItem {
  return {
    id: "item-1",
    domainId: "domain-1",
    domainName: "example.com",
    status: "succeeded",
    before: null,
    after: null,
    readback: null,
    errorCode: null,
    errorMessage: null,
    attempts: 1,
    ...overrides,
  };
}

describe("nameserver change retry handoff", () => {
  it("parses one-shot route state, keeps order, drops invalid IDs and dedupes", () => {
    expect(
      parseNameserverChangeLocationState({
        selectDomainIds: ["d-2", "", "d-1", "d-2", 42, "  "],
        openNameserverChange: true,
      }),
    ).toEqual({ domainIds: ["d-2", "d-1"], open: true });
  });

  it("does not open the dialog without valid IDs or explicit flag", () => {
    expect(parseNameserverChangeLocationState(null)).toEqual({ domainIds: [], open: false });
    expect(
      parseNameserverChangeLocationState({ selectDomainIds: ["d-1"], openNameserverChange: false }),
    ).toEqual({ domainIds: ["d-1"], open: false });
    expect(
      parseNameserverChangeLocationState({ selectDomainIds: [], openNameserverChange: true }),
    ).toEqual({ domainIds: [], open: false });
  });

  it("caps the seeded selection at the 500-domain limit", () => {
    const ids = Array.from({ length: 520 }, (_, index) => `d-${index}`);
    const parsed = parseNameserverChangeLocationState({
      selectDomainIds: ids,
      openNameserverChange: true,
    });
    expect(parsed.domainIds).toHaveLength(500);
    expect(parsed.domainIds[0]).toBe("d-0");
    expect(parsed.domainIds[499]).toBe("d-499");
    expect(parsed.open).toBe(true);
  });

  it("collects failed, unknown and skipped domain IDs in result order", () => {
    const ids = retryableDomainIds([
      item({ id: "1", domainId: "ok-1", status: "succeeded" }),
      item({ id: "2", domainId: "failed-1", status: "failed" }),
      item({ id: "3", domainId: "unknown-1", status: "unknown" }),
      item({ id: "4", domainId: "presumed-1", status: "presumed_success" }),
      item({ id: "5", domainId: "skipped-1", status: "skipped" }),
      item({ id: "6", domainId: null, status: "failed" }),
      item({ id: "7", domainId: "failed-2", status: "failed" }),
    ]);
    expect(ids).toEqual(["failed-1", "unknown-1", "skipped-1", "failed-2"]);
  });
});
