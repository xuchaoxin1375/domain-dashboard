import fs from "node:fs";

export interface SpaceshipConfigRow {
  row: number;
  label: string;
  apiKey: string;
  apiSecret: string;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    if (row.some((value) => value.trim() !== "")) rows.push(row);
    row = [];
  };

  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      pushField();
    } else if (char === "\n") {
      pushRow();
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field !== "" || row.length > 0 || quoted) pushRow();
  return rows;
}

export function readSpaceshipConfig(filePath: string): SpaceshipConfigRow[] {
  const text = fs.readFileSync(filePath, "utf8");
  const rows = parseCsv(text);
  if (rows.length === 0) throw new Error("配置文件为空。");

  const headerRow = rows[0];
  if (!headerRow) throw new Error("配置文件为空。");
  const header = headerRow.map((value) => value.trim().toLowerCase());
  const accountIndex = header.indexOf("account");
  const keyIndex = header.indexOf("api_key");
  const secretIndex = header.indexOf("api_secret");
  if (accountIndex < 0 || keyIndex < 0 || secretIndex < 0) {
    throw new Error("配置文件缺少 account、api_key 或 api_secret 列。");
  }

  return rows.slice(1).map((values, index) => ({
    row: index + 1,
    label: (values[accountIndex] ?? "").trim() || `Spaceship 账号 ${index + 1}`,
    apiKey: (values[keyIndex] ?? "").trim(),
    apiSecret: (values[secretIndex] ?? "").trim(),
  }));
}
