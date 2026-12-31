import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TableFooter } from "../src/components/table/TableFooter.js";
import { TableOverlayScrollbars } from "../src/components/table/TableOverlayScrollbars.js";
import {
  computeTableScrollMaxHeight,
  resolveBelowCardHeight,
  TABLE_BELOW_CARD_FOOTNOTE_LIMIT,
  TABLE_SCROLL_LANE,
  TABLE_SCROLL_MIN_VIEWPORT_HEIGHT,
} from "../src/lib/table-viewport.js";

describe("table viewport geometry", () => {
  it("sizes the table scroll area from viewport height minus topbar, footer and bottom gap", () => {
    expect(
      computeTableScrollMaxHeight({
        viewportHeight: 900,
        topbarHeight: 56,
        footerHeight: 67,
      }),
    ).toBe(900 - 56 - 67 - 24);
  });

  it("subtracts in-card bulk bar and horizontal scrollbar lane when present", () => {
    const withChrome = computeTableScrollMaxHeight({
      viewportHeight: 900,
      topbarHeight: 56,
      footerHeight: 67 + 60 + TABLE_SCROLL_LANE,
    });
    expect(withChrome).toBe(900 - 56 - (67 + 60 + 16) - 24);
  });

  it("reserves the sticky toolbar and content below the card so the table top stays visible at max page scroll", () => {
    const withStickyChrome = computeTableScrollMaxHeight({
      viewportHeight: 900,
      topbarHeight: 56,
      footerHeight: 67,
      belowCardHeight: 29.6,
      stickyDockHeight: 78,
    });
    expect(withStickyChrome).toBe(Math.floor(900 - 56 - 67 - 29.6 - 78 - 24));
    expect(
      computeTableScrollMaxHeight({
        viewportHeight: 900,
        topbarHeight: 56,
        footerHeight: 67,
        belowCardHeight: -10,
        stickyDockHeight: Number.NaN,
      }),
    ).toBe(900 - 56 - 67 - 24);
  });

  it("only treats a small trailing footnote below the card as reserved height", () => {
    expect(resolveBelowCardHeight(29.6)).toBe(29.6);
    expect(resolveBelowCardHeight(TABLE_BELOW_CARD_FOOTNOTE_LIMIT)).toBe(
      TABLE_BELOW_CARD_FOOTNOTE_LIMIT,
    );
    expect(resolveBelowCardHeight(TABLE_BELOW_CARD_FOOTNOTE_LIMIT + 1)).toBe(0);
    expect(resolveBelowCardHeight(-4)).toBe(0);
    expect(resolveBelowCardHeight(Number.NaN)).toBe(0);
  });

  it("keeps a minimum height so short viewports fall back to page scrolling", () => {
    expect(
      computeTableScrollMaxHeight({
        viewportHeight: 300,
        topbarHeight: 56,
        footerHeight: 67,
      }),
    ).toBe(TABLE_SCROLL_MIN_VIEWPORT_HEIGHT);
    expect(
      computeTableScrollMaxHeight({
        viewportHeight: Number.NaN,
        topbarHeight: 56,
        footerHeight: 0,
      }),
    ).toBe(TABLE_SCROLL_MIN_VIEWPORT_HEIGHT);
  });
});

describe("TableOverlayScrollbars", () => {
  it("always renders both scrollbar lanes so the side scrollbar stays visible", () => {
    const html = renderToStaticMarkup(
      createElement(TableOverlayScrollbars, {
        targetRef: { current: null },
        horizontalLabel: "横向滚动域名列表",
        verticalLabel: "纵向滚动域名列表",
      }),
    );
    expect(html).toContain("table-overlay-scrollbar table-overlay-scrollbar-x");
    expect(html).toContain("table-overlay-scrollbar table-overlay-scrollbar-y");
    expect(html).toContain("table-overlay-lane");
    expect(html).toContain("table-overlay-thumb");
    expect(html).toContain('aria-label="横向滚动域名列表"');
    expect(html).toContain('aria-label="纵向滚动域名列表"');
    expect(html).toContain('aria-label="横向滚动域名列表：向左"');
    expect(html).toContain('aria-label="横向滚动域名列表：向右"');
    expect(html).toContain('aria-label="纵向滚动域名列表：向上"');
    expect(html).toContain('aria-label="纵向滚动域名列表：向下"');
    expect(html).toContain("table-overlay-arrow-icon-up");
    expect(html).toContain("table-overlay-arrow-icon-down");
    expect(html).toContain("table-overlay-arrow-icon-left");
    expect(html).toContain("table-overlay-arrow-icon-right");
    expect(html).not.toMatch(/class="table-overlay-scrollbar[^"]*"[^>]* hidden/);
  });

  it("renders the shared footer scrollbar slot used by table viewport scrollbars", () => {
    const html = renderToStaticMarkup(
      createElement(TableFooter, {
        summary: "第 1–10 条，共 10 条",
      }),
    );
    expect(html).toContain('class="table-footer-scrollbar"');
    expect(html).toContain('class="table-footer-main"');
  });
});
