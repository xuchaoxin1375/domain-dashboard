import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/import/csv.js";

describe("CSV parser", () => {
  it("parses quoted fields, BOM and CRLF", () => {
    const rows = parseCsv('\uFEFFa,"b,c","d""e"\r\n1,2,3\r\n');
    expect(rows).toEqual([
      ["a", "b,c", 'd"e'],
      ["1", "2", "3"],
    ]);
  });

  it("drops blank rows and trailing empty lines", () => {
    expect(parseCsv("a,b\n,,\n1,2\n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});
