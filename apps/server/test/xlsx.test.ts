import { describe, expect, it } from "vitest";
import { buildXlsx } from "../src/export/xlsx.js";
import { readZipEntries } from "./helpers/zip.js";

function sheetXml(buffer: Buffer): string {
  const entries = readZipEntries(buffer);
  for (const name of [
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/styles.xml",
    "xl/worksheets/sheet1.xml",
  ]) {
    expect(entries.has(name)).toBe(true);
  }
  return entries.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
}

describe("XLSX writer", () => {
  it("writes typed cells, header styling, frozen header and autofilter", () => {
    const buffer = buildXlsx({
      name: "domains",
      columns: [
        { header: "name", type: "text" },
        { header: "account_blocked", type: "boolean" },
        { header: "expires_at", type: "date" },
        { header: "auto_renew", type: "boolean" },
      ],
      rows: [
        ["example.com", true, "2026-01-15", null],
        ["=SUM(1,1)&<x>", false, "", true],
      ],
    });
    const entries = readZipEntries(buffer);
    const sheet = sheetXml(buffer);
    const serial = Math.round((Date.UTC(2026, 0, 15) - Date.UTC(1899, 11, 30)) / 86_400_000);

    expect(entries.get("xl/workbook.xml")?.toString("utf8")).toContain(
      '<sheet name="domains" sheetId="1" r:id="rId1"/>',
    );
    expect(sheet).toContain('<dimension ref="A1:D3"/>');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('topLeftCell="A2"');
    expect(sheet).toContain('<autoFilter ref="A1:D3"/>');
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr">');
    expect(sheet).toContain('<c r="B2" t="b"><v>1</v></c>');
    expect(sheet).toContain(`<c r="C2" s="2"><v>${serial}</v></c>`);
    expect(sheet).toContain('<c r="B3" t="b"><v>0</v></c>');
    expect(sheet).toContain('<c r="D3" t="b"><v>1</v></c>');
    expect(sheet).not.toContain('r="C3"');
    expect(sheet).not.toContain('r="D2"');
    expect(sheet).toContain(
      '<c r="A3" t="inlineStr"><is><t xml:space="preserve">=SUM(1,1)&amp;&lt;x&gt;</t></is></c>',
    );
    expect(sheet).not.toContain("<f>");
  });

  it("writes a header-only workbook for empty rows", () => {
    const sheet = sheetXml(
      buildXlsx({
        name: "domains",
        columns: [
          { header: "name", type: "text" },
          { header: "locked", type: "boolean" },
        ],
        rows: [],
      }),
    );
    expect(sheet).toContain('<dimension ref="A1:B1"/>');
    expect(sheet).toContain('<autoFilter ref="A1:B1"/>');
    expect(sheet.match(/<row r="/g)).toHaveLength(1);
  });

  it("escapes sheet names and strips invalid XML control characters", () => {
    const buffer = buildXlsx({
      name: 'do&"mains',
      columns: [{ header: "name", type: "text" }],
      rows: [["bad\u0000value\u0007"]],
    });
    const entries = readZipEntries(buffer);
    expect(entries.get("xl/workbook.xml")?.toString("utf8")).toContain('name="do&amp;&quot;mains"');
    expect(entries.get("xl/worksheets/sheet1.xml")?.toString("utf8")).toContain(
      '<t xml:space="preserve">badvalue</t>',
    );
  });
});
