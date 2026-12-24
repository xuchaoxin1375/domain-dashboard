import { describe, expect, it } from "vitest";
import {
  buildFilterCountsCsv,
  escapeCsvCell,
  filterCountsFilename,
} from "../src/lib/filter-export.js";

describe("filter counts CSV export", () => {
  it("escapes commas, quotes, CR and LF", () => {
    expect(escapeCsvCell("plain")).toBe("plain");
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsvCell("line1\r\nline2")).toBe('"line1\r\nline2"');
  });

  it("builds BOM + CRLF CSV keeping the incoming option order and defaulting counts", () => {
    const csv = buildFilterCountsCsv([
      { label: "Zeta", count: 3 },
      { label: 'Comma, "quoted"', count: 1 },
      { label: "Missing" },
    ]);
    expect(csv).toBe('\uFEFFvalue,count\r\nZeta,3\r\n"Comma, ""quoted""",1\r\nMissing,0\r\n');
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });

  it("builds source- and time-stamped filenames with a safe field key", () => {
    const date = new Date(2026, 11, 24, 9, 5, 7);
    expect(filterCountsFilename("accounts", "skipSync", date)).toBe(
      "domain-dashboard_accounts_counts_skipSync_20261224-090507.csv",
    );
    expect(filterCountsFilename("domains", "provider / all", date)).toBe(
      "domain-dashboard_domains_counts_provider-all_20261224-090507.csv",
    );
    expect(filterCountsFilename("domains", "   ", date)).toBe(
      "domain-dashboard_domains_counts_field_20261224-090507.csv",
    );
  });
});
