import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvRecords, removeCsvDataRow } from "../src/import/csv.js";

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

  it("tracks original record slices for precise data-row removal", () => {
    const crlf = '\uFEFFa,b\r\n1,2\r\n"3,4","5""6"\r\n';
    const records = parseCsvRecords(crlf);
    expect(records.map((record) => record.values)).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3,4", '5"6'],
    ]);
    expect(removeCsvDataRow(crlf, 1)).toBe('\uFEFFa,b\r\n"3,4","5""6"\r\n');
    expect(removeCsvDataRow(crlf, 2)).toBe("\uFEFFa,b\r\n1,2\r\n");

    const quotedNewline = 'a,b\r\n"x\ny",1\r\nz,2\r\n';
    expect(removeCsvDataRow(quotedNewline, 1)).toBe("a,b\r\nz,2\r\n");

    const noTrailingNewline = "a,b\n1,2\n3,4";
    expect(removeCsvDataRow(noTrailingNewline, 2)).toBe("a,b\n1,2\n");
    expect(() => removeCsvDataRow("a,b\n1,2\n", 2)).toThrow(RangeError);
  });
});
