import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageScrollbar } from "../src/components/PageScrollbar.js";
import {
  computePageScrollbarThumb,
  PAGE_SCROLLBAR_MIN_THUMB_HEIGHT,
  scrollTopForThumbCenter,
  scrollTopFromThumbDrag,
} from "../src/lib/page-scrollbar.js";

describe("page scrollbar geometry", () => {
  it("hides the bar when the page does not scroll", () => {
    const state = computePageScrollbarThumb({
      scrollHeight: 800,
      clientHeight: 800,
      trackHeight: 800,
      scrollTop: 0,
    });
    expect(state.visible).toBe(false);
    expect(state.thumbHeight).toBe(0);
    expect(state.offset).toBe(0);
  });

  it("maps thumb height and offset to the page scroll position", () => {
    const start = computePageScrollbarThumb({
      scrollHeight: 4000,
      clientHeight: 800,
      trackHeight: 800,
      scrollTop: 0,
    });
    expect(start.visible).toBe(true);
    expect(start.thumbHeight).toBeCloseTo((800 * 800) / 4000);
    expect(start.maxOffset).toBeCloseTo(800 - start.thumbHeight);
    expect(start.offset).toBe(0);

    const end = computePageScrollbarThumb({
      scrollHeight: 4000,
      clientHeight: 800,
      trackHeight: 800,
      scrollTop: 3200,
    });
    expect(end.offset).toBeCloseTo(end.maxOffset);

    const middle = computePageScrollbarThumb({
      scrollHeight: 4000,
      clientHeight: 800,
      trackHeight: 800,
      scrollTop: 1600,
    });
    expect(middle.offset).toBeCloseTo(middle.maxOffset / 2);
  });

  it("keeps a minimum draggable thumb height and clamps out-of-range scroll", () => {
    const state = computePageScrollbarThumb({
      scrollHeight: 200_000,
      clientHeight: 800,
      trackHeight: 800,
      scrollTop: 999_999,
    });
    expect(state.thumbHeight).toBe(PAGE_SCROLLBAR_MIN_THUMB_HEIGHT);
    expect(state.offset).toBeCloseTo(state.maxOffset);
  });

  it("converts thumb drag delta and track clicks into scrollTop", () => {
    expect(
      scrollTopFromThumbDrag({
        startScrollTop: 100,
        deltaY: 50,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(200);
    expect(
      scrollTopFromThumbDrag({
        startScrollTop: 100,
        deltaY: -500,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(0);
    expect(
      scrollTopFromThumbDrag({
        startScrollTop: 900,
        deltaY: 500,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(1000);

    expect(
      scrollTopForThumbCenter({
        pointerY: 50,
        thumbHeight: 28,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBeCloseTo(72);
    expect(
      scrollTopForThumbCenter({
        pointerY: 0,
        thumbHeight: 28,
        maxScroll: 1000,
        maxOffset: 500,
      }),
    ).toBe(0);
  });
});

describe("PageScrollbar", () => {
  it("renders a custom right-edge thumb instead of a native root scrollbar", () => {
    const html = renderToStaticMarkup(createElement(PageScrollbar));
    expect(html).toContain('class="page-scrollbar"');
    expect(html).toContain("page-scrollbar-track");
    expect(html).toContain("page-scrollbar-thumb");
    expect(html).toContain('aria-label="页面纵向滚动条"');
    expect(html).toContain("hidden");
  });
});
