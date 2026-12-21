import { describe, expect, it } from "vitest";
import {
  base64FromBytes,
  planCsvFiles,
  planFolderFiles,
  planZipFile,
} from "../src/lib/account-upload.js";

describe("account config upload selection helpers", () => {
  it("plans CSV selection, filters non-CSV, rejects duplicates and enforces limits", () => {
    const selected = planCsvFiles([
      { name: "spaceship.csv", size: 10 },
      { name: "notes.txt", size: 20 },
      { name: "hostinger.CSV", size: 30 },
    ]);
    expect(selected.error).toBeNull();
    expect(selected.items.map((item) => item.sourceName)).toEqual([
      "spaceship.csv",
      "hostinger.CSV",
    ]);

    expect(planCsvFiles([{ name: "notes.txt", size: 1 }]).error).toBe("所选文件中没有 .csv 文件。");
    expect(
      planCsvFiles([
        { name: "spaceship.csv", size: 1 },
        { name: "SPACESHIP.CSV", size: 1 },
      ]).error,
    ).toContain("重复的 CSV 文件名");
    expect(planCsvFiles([{ name: "spaceship.csv", size: 1024 * 1024 + 1 }]).error).toContain(
      "超过 1 MiB",
    );
    expect(
      planCsvFiles(Array.from({ length: 51 }, (_, index) => ({ name: `f${index}.csv`, size: 1 })))
        .error,
    ).toContain("最多上传 50 个 CSV");
    expect(
      planCsvFiles(
        Array.from({ length: 5 }, (_, index) => ({
          name: `f${index}.csv`,
          size: 900 * 1024,
        })),
      ).error,
    ).toContain("合计超过 4 MiB");
  });

  it("plans folder selection by basename and relative display path", () => {
    const result = planFolderFiles([
      {
        name: "spaceship.csv",
        webkitRelativePath: "export/spaceship.csv",
        size: 12,
      },
      { name: "notes.txt", webkitRelativePath: "export/notes.txt", size: 4 },
      { name: "hostinger.csv", webkitRelativePath: "", size: 8 },
    ]);
    expect(result.error).toBeNull();
    expect(result.items.map((item) => item.sourceName)).toEqual([
      "export/spaceship.csv",
      "hostinger.csv",
    ]);

    const duplicate = planFolderFiles([
      { name: "spaceship.csv", webkitRelativePath: "a/spaceship.csv", size: 1 },
      { name: "spaceship.csv", webkitRelativePath: "b/spaceship.csv", size: 1 },
    ]);
    expect(duplicate.error).toContain("重复的 CSV 文件名");

    expect(planFolderFiles([{ name: "notes.txt", size: 1 }]).error).toBe(
      "所选文件夹中没有 .csv 文件。",
    );
  });

  it("plans ZIP selection and validates extension and size", () => {
    expect(planZipFile(undefined)).toEqual({ items: [], error: null });
    expect(planZipFile({ name: "configs.zip", size: 123 })).toEqual({
      items: [{ file: { name: "configs.zip", size: 123 }, sourceName: "configs.zip" }],
      error: null,
    });
    expect(planZipFile({ name: "configs.txt", size: 12 }).error).toBe("请选择 .zip 压缩包。");
    expect(planZipFile({ name: "configs.zip", size: 4 * 1024 * 1024 + 1 }).error).toContain(
      "超过 4 MiB",
    );
  });

  it("encodes bytes as base64", () => {
    const bytes = new TextEncoder().encode("account,api_key\nA,key\n");
    expect(base64FromBytes(bytes)).toBe(
      Buffer.from("account,api_key\nA,key\n", "utf8").toString("base64"),
    );
    expect(base64FromBytes(new Uint8Array())).toBe("");
  });
});
