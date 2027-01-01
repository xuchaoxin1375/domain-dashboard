import type { WhoisBatchItem } from "@domain-dashboard/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type WhoisResultPrefsController,
  WhoisResultTable,
} from "../src/components/WhoisResultTable.js";
import { WHOIS_RESULT_COLUMNS } from "../src/lib/table-prefs.js";
import {
  computeTableScrollbarThumb,
  scrollByArrowStep,
  scrollLeftForThumbCenter,
  scrollLeftFromThumbDrag,
  TABLE_SCROLLBAR_ARROW_STEP_X,
  TABLE_SCROLLBAR_ARROW_STEP_Y,
  TABLE_SCROLLBAR_MIN_THUMB_WIDTH,
} from "../src/lib/table-scrollbar.js";

describe("table scrollbar geometry", () => {
  it("hides the proxy bar when the table does not overflow", () => {
    const state = computeTableScrollbarThumb({
      scrollWidth: 1126,
      clientWidth: 1126,
      trackWidth: 1126,
      scrollLeft: 0,
    });
    expect(state.visible).toBe(false);
    expect(state.thumbWidth).toBe(0);
    expect(state.offset).toBe(0);
  });

  it("maps thumb width and offset to scroll position", () => {
    const start = computeTableScrollbarThumb({
      scrollWidth: 2400,
      clientWidth: 1126,
      trackWidth: 1126,
      scrollLeft: 0,
    });
    expect(start.visible).toBe(true);
    expect(start.thumbWidth).toBeCloseTo((1126 * 1126) / 2400);
    expect(start.maxOffset).toBeCloseTo(1126 - start.thumbWidth);
    expect(start.offset).toBe(0);

    const end = computeTableScrollbarThumb({
      scrollWidth: 2400,
      clientWidth: 1126,
      trackWidth: 1126,
      scrollLeft: 2400 - 1126,
    });
    expect(end.offset).toBeCloseTo(end.maxOffset);

    const middle = computeTableScrollbarThumb({
      scrollWidth: 2400,
      clientWidth: 1126,
      trackWidth: 1126,
      scrollLeft: (2400 - 1126) / 2,
    });
    expect(middle.offset).toBeCloseTo(middle.maxOffset / 2);
  });

  it("keeps a minimum draggable thumb width and clamps out-of-range scroll", () => {
    const state = computeTableScrollbarThumb({
      scrollWidth: 100_000,
      clientWidth: 320,
      trackWidth: 320,
      scrollLeft: 999_999,
    });
    expect(state.thumbWidth).toBe(TABLE_SCROLLBAR_MIN_THUMB_WIDTH);
    expect(state.offset).toBeCloseTo(state.maxOffset);
  });

  it("steps by the arrow buttons and clamps within the scroll range", () => {
    expect(TABLE_SCROLLBAR_ARROW_STEP_X).toBeGreaterThan(0);
    expect(TABLE_SCROLLBAR_ARROW_STEP_Y).toBeGreaterThan(0);
    expect(
      scrollByArrowStep({ current: 100, step: TABLE_SCROLLBAR_ARROW_STEP_X, maxScroll: 1000 }),
    ).toBe(180);
    expect(scrollByArrowStep({ current: 100, step: -44, maxScroll: 1000 })).toBe(56);
    expect(scrollByArrowStep({ current: 10, step: -44, maxScroll: 1000 })).toBe(0);
    expect(scrollByArrowStep({ current: 980, step: 80, maxScroll: 1000 })).toBe(1000);
    expect(scrollByArrowStep({ current: 100, step: 80, maxScroll: 0 })).toBe(0);
  });

  it("converts thumb drag delta and track clicks into scrollLeft", () => {
    expect(
      scrollLeftFromThumbDrag({
        startScrollLeft: 100,
        deltaX: 50,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(200);
    expect(
      scrollLeftFromThumbDrag({
        startScrollLeft: 100,
        deltaX: -500,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(0);
    expect(
      scrollLeftFromThumbDrag({
        startScrollLeft: 900,
        deltaX: 500,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(1000);

    expect(
      scrollLeftForThumbCenter({
        pointerX: 50,
        thumbWidth: 28,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBeCloseTo(72);
    expect(
      scrollLeftForThumbCenter({
        pointerX: 0,
        thumbWidth: 28,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(0);
  });
});

function whoisItem(): WhoisBatchItem {
  return {
    domain: "example.com",
    status: "registered",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Example Registry",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: null,
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [],
    statusDetails: [],
    holdStatuses: [],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    dsRecords: [],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: null,
    durationMs: 0,
    cached: false,
    startedAt: null,
  };
}

function whoisPrefs(): WhoisResultPrefsController {
  return {
    prefs: {
      columns: {
        registry: false,
        createdAt: false,
        updatedAt: false,
        nameservers: false,
        statuses: false,
        abuseEmail: false,
        dnssec: false,
        whoisServer: false,
        fetchedAt: false,
        durationMs: false,
      },
      columnOrder: WHOIS_RESULT_COLUMNS.map((column) => column.key),
      widths: Object.fromEntries(
        WHOIS_RESULT_COLUMNS.map((column) => [column.key, column.width]),
      ) as WhoisResultPrefsController["prefs"]["widths"],
    },
    defaults: {
      columns: {
        registry: false,
        createdAt: false,
        updatedAt: false,
        nameservers: false,
        statuses: false,
        abuseEmail: false,
        dnssec: false,
        whoisServer: false,
        fetchedAt: false,
        durationMs: false,
      },
      columnOrder: WHOIS_RESULT_COLUMNS.map((column) => column.key),
      widths: Object.fromEntries(
        WHOIS_RESULT_COLUMNS.map((column) => [column.key, column.width]),
      ) as WhoisResultPrefsController["prefs"]["widths"],
    },
    visibleColumns: WHOIS_RESULT_COLUMNS.filter((column) => column.required),
    setWidth: () => undefined,
    setVisible: () => undefined,
    moveColumn: () => undefined,
    moveColumnTo: () => undefined,
    resetColumns: () => undefined,
    resetWidths: () => undefined,
    resetOrder: () => undefined,
    reset: () => undefined,
  };
}

describe("WhoisResultTable scrollbar wiring", () => {
  it("renders the result table as an independent scroll viewport with overlay scrollbars", () => {
    const html = renderToStaticMarkup(
      createElement(WhoisResultTable, {
        items: [whoisItem()],
        prefs: whoisPrefs(),
        activeDomain: null,
        onOpen: () => undefined,
        selectedDomains: new Set<string>(),
        onToggleSelect: () => undefined,
        scrollRef: { current: null },
      }),
    );
    expect(html).toContain("table-card whois-result-card table-viewport-card");
    expect(html).toContain("table-scroll-frame");
    expect(html).toContain('class="table-scroll"');
    expect(html).toContain("table-overlay-scrollbar table-overlay-scrollbar-x");
    expect(html).toContain("table-overlay-scrollbar table-overlay-scrollbar-y");
    expect(html).toContain("table-overlay-lane");
    expect(html).toContain('aria-label="横向滚动注册局查询结果"');
    expect(html).toContain('aria-label="纵向滚动注册局查询结果"');
    expect(html).toContain('aria-label="横向滚动注册局查询结果：向左"');
    expect(html).toContain('aria-label="纵向滚动注册局查询结果：向下"');
  });
});
