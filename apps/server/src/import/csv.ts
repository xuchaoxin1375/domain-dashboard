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
