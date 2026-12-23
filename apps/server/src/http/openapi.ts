type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const BINARY_RESPONSES = [
  {
    path: "/api/v1/export/accounts.csv",
    methods: ["get"],
    contentType: "text/csv",
    binary: false,
    description: "账号清单 CSV 导出（text/csv; charset=utf-8，带 UTF-8 BOM）。",
  },
  {
    path: "/api/v1/export/accounts.xlsx",
    methods: ["get"],
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    binary: true,
    description: "账号清单 XLSX 工作簿导出（二进制响应）。",
  },
  {
    path: "/api/v1/export/domains.csv",
    methods: ["get", "post"],
    contentType: "text/csv",
    binary: false,
    description: "域名 CSV 导出（text/csv; charset=utf-8，带 UTF-8 BOM）。",
  },
  {
    path: "/api/v1/export/domains.xlsx",
    methods: ["get", "post"],
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    binary: true,
    description: "域名 XLSX 工作簿导出（二进制响应）。",
  },
  {
    path: "/api/v1/whois/jobs/{id}/export.csv",
    methods: ["get"],
    contentType: "text/csv",
    binary: false,
    description: "WHOIS 批量任务 CSV 导出（text/csv; charset=utf-8，带 UTF-8 BOM）。",
  },
  {
    path: "/api/v1/whois/history/{id}/export.csv",
    methods: ["get"],
    contentType: "text/csv",
    binary: false,
    description: "WHOIS 历史任务 CSV 导出（text/csv; charset=utf-8，带 UTF-8 BOM）。",
  },
] as const;

/**
 * 为 CSV/XLSX 等非 JSON 响应补充 OpenAPI 200 content。
 *
 * 这些路由不能声明 Zod response schema（否则会被 JSON serializer 改写），
 * 因此在生成文档后补充实际响应类型说明，而运行时仍直接发送文本或二进制。
 */
export function decorateOpenApiDocument(document: UnknownRecord): UnknownRecord {
  const paths = document.paths;
  if (!isRecord(paths)) return document;
  for (const binary of BINARY_RESPONSES) {
    const pathItem = paths[binary.path];
    if (!isRecord(pathItem)) continue;
    for (const method of binary.methods) {
      const operation = pathItem[method];
      if (!isRecord(operation)) continue;
      const responses = operation.responses;
      if (!isRecord(responses)) continue;
      const ok = responses["200"];
      if (!isRecord(ok)) continue;
      ok.description = binary.description;
      ok.content = {
        [binary.contentType]: {
          schema: binary.binary
            ? { type: "string", format: "binary" }
            : { type: "string", description: "UTF-8 文本（含 BOM）。" },
        },
      };
    }
  }
  return document;
}
