export interface ParsedCsvRecord {
  values: string[];
  start: number;
  end: number;
}

/**
 * 解析 CSV 并保留每条记录在原文本中的起止位置（含末尾换行），供配置写回精确删除单行。
 * 全空行与 parseCsv 一样被忽略，因此 records[0] 是表头，records[n] 是第 n 行数据。
 */
export function parseCsvRecords(text: string): ParsedCsvRecord[] {
  const records: ParsedCsvRecord[] = [];
  const bomLength = text.startsWith("\uFEFF") ? 1 : 0;
  let recordStart = bomLength;
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const pushRecord = (end: number) => {
    row.push(field);
    field = "";
    if (row.some((value) => value.trim() !== "")) {
      records.push({ values: row, start: recordStart, end });
    }
    row = [];
    recordStart = end;
  };

  for (let index = bomLength; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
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
      row.push(field);
      field = "";
    } else if (char === "\n") {
      pushRecord(index + 1);
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field !== "" || row.length > 0 || quoted) {
    row.push(field);
    field = "";
    if (row.some((value) => value.trim() !== "")) {
      records.push({ values: row, start: recordStart, end: text.length });
    }
  }
  return records;
}

export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text).map((record) => record.values);
}

/** 删除 1-based 数据行（不含表头），只切掉对应记录原始片段，保留表头、BOM、换行与其他行。 */
export function removeCsvDataRow(text: string, rowNumber: number): string {
  if (!Number.isInteger(rowNumber) || rowNumber < 1) {
    throw new RangeError(`Invalid CSV data row: ${rowNumber}`);
  }
  const records = parseCsvRecords(text);
  const record = records[rowNumber];
  if (!record) throw new RangeError(`CSV data row not found: ${rowNumber}`);
  return text.slice(0, record.start) + text.slice(record.end);
}

/** 序列化单行 CSV；包含逗号、引号、换行时使用双引号并转义引号。 */
export function serializeCsvRecord(values: string[]): string {
  return values
    .map((value) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value))
    .join(",");
}

/** 替换 1-based 数据行（不含表头），保留原行尾与文件其余内容。 */
export function replaceCsvDataRow(text: string, rowNumber: number, values: string[]): string {
  if (!Number.isInteger(rowNumber) || rowNumber < 1) {
    throw new RangeError(`Invalid CSV data row: ${rowNumber}`);
  }
  const records = parseCsvRecords(text);
  const record = records[rowNumber];
  if (!record) throw new RangeError(`CSV data row not found: ${rowNumber}`);
  const raw = text.slice(record.start, record.end);
  const ending = /\r?\n$/.exec(raw)?.[0] ?? "";
  return text.slice(0, record.start) + serializeCsvRecord(values) + ending + text.slice(record.end);
}

/** 在文件末尾追加一条记录，沿用文件原有换行风格与末尾换行习惯。 */
export function appendCsvDataRow(text: string, values: string[]): string {
  const serialized = serializeCsvRecord(values);
  if (text.length === 0) return `${serialized}\n`;
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  if (text.endsWith("\n")) return `${text}${serialized}${newline}`;
  return `${text}${newline}${serialized}`;
}
