import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TableFooter } from "../src/components/table/TableFooter.js";
import { TablePagination } from "../src/components/table/TablePagination.js";

describe("TableFooter", () => {
  it("renders the shared sticky footer structure with summary, page size, pagination and scrollbar slot", () => {
    const html = renderToStaticMarkup(
      createElement(TableFooter, {
        summary: "第 11–20 条，共 42 条",
        pageSize: { value: 10, options: [10, 20, 50], onChange: () => undefined },
        pagination: createElement(TablePagination, {
          page: 2,
          totalPages: 5,
          label: "测试分页",
          onPageChange: () => undefined,
        }),
        scrollbar: createElement("div", { className: "test-scrollbar" }, "滚动条槽位"),
        className: "accounts-table-footer",
      }),
    );

    expect(html).toContain("table-footer-structured");
    expect(html).toContain("table-footer-sticky");
    expect(html).toContain("accounts-table-footer");
    expect(html).toContain("test-scrollbar");
    expect(html).toContain("table-footer-summary");
    expect(html).toContain("第 11–20 条，共 42 条");
    expect(html).toContain("table-footer-actions");
    expect(html).toContain("每页");
    expect(html).toContain('aria-label="测试分页"');
    expect(html).toContain('aria-current="page"');
  });

  it("can opt out of sticky positioning for inner scroll areas and omit optional controls", () => {
    const html = renderToStaticMarkup(
      createElement(TableFooter, {
        summary: "共 3 条",
        sticky: false,
      }),
    );

    expect(html).toContain("table-footer-structured");
    expect(html).not.toContain("table-footer-sticky");
    expect(html).not.toContain("page-size");
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("table-scrollbar");
  });
});
