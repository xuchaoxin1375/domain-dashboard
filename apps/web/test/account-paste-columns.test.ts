import { describe, expect, it } from "vitest";
import { headerFitWidth } from "../src/lib/table-geometry.js";
import { ACCOUNT_PASTE_COLUMNS, ACCOUNT_PASTE_TABLE_COLUMNS } from "../src/lib/table-prefs.js";

describe("account paste preview columns", () => {
  it("keeps selection fixed and defines resizable data columns with safe header widths", () => {
    expect(ACCOUNT_PASTE_COLUMNS.map((column) => column.key)).toEqual([
      "select",
      "row",
      "provider",
      "account",
      "label",
      "action",
      "targetFile",
      "message",
    ]);
    const select = ACCOUNT_PASTE_COLUMNS[0];
    expect(select).toMatchObject({ key: "select", width: 44, min: 44, max: 44 });
    expect(ACCOUNT_PASTE_TABLE_COLUMNS.map((column) => column.key)).toEqual([
      "row",
      "provider",
      "account",
      "label",
      "action",
      "targetFile",
      "message",
    ]);
    for (const column of ACCOUNT_PASTE_TABLE_COLUMNS) {
      expect(column.required).toBe(true);
      expect(column.width).toBeGreaterThanOrEqual(column.min);
      expect(column.min).toBeGreaterThanOrEqual(headerFitWidth(column.label));
    }
  });
});
