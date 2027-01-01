import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  bulkGuideDisabledReason,
  bulkGuideSubText,
  resolveBulkEntryFocusTarget,
  resolveBulkModeState,
  shouldOverflowBulkActions,
} from "../src/lib/bulk-mode.js";

describe("resolveBulkModeState", () => {
  it("keeps default zero-selection state hidden", () => {
    expect(resolveBulkModeState({ guideOpen: false, selectedCount: 0 })).toEqual({
      active: false,
      guide: false,
    });
  });

  it("enters guide mode when opened with zero selection", () => {
    expect(resolveBulkModeState({ guideOpen: true, selectedCount: 0 })).toEqual({
      active: true,
      guide: true,
    });
  });

  it("switches to normal bulk mode once any item is selected", () => {
    expect(resolveBulkModeState({ guideOpen: true, selectedCount: 1 })).toEqual({
      active: true,
      guide: false,
    });
    expect(resolveBulkModeState({ guideOpen: false, selectedCount: 1 })).toEqual({
      active: true,
      guide: false,
    });
  });

  it("returns to guide mode after clearing selection when guide was opened via entry", () => {
    expect(resolveBulkModeState({ guideOpen: true, selectedCount: 0 })).toEqual({
      active: true,
      guide: true,
    });
  });
});

describe("resolveBulkEntryFocusTarget", () => {
  it("returns focus to the inline entry when opened inline", () => {
    expect(
      resolveBulkEntryFocusTarget({ origin: "inline", inlineConnected: true, moreConnected: true }),
    ).toBe("inline");
  });

  it("returns focus to More when opened from the More sheet", () => {
    expect(
      resolveBulkEntryFocusTarget({ origin: "more", inlineConnected: true, moreConnected: true }),
    ).toBe("more");
  });

  it("falls back to the surviving trigger after crossing the narrow breakpoint", () => {
    expect(
      resolveBulkEntryFocusTarget({
        origin: "inline",
        inlineConnected: false,
        moreConnected: true,
      }),
    ).toBe("more");
    expect(
      resolveBulkEntryFocusTarget({ origin: "more", inlineConnected: true, moreConnected: false }),
    ).toBe("inline");
  });

  it("returns null when neither trigger is connected", () => {
    expect(
      resolveBulkEntryFocusTarget({ origin: null, inlineConnected: false, moreConnected: false }),
    ).toBeNull();
  });
});

describe("shouldOverflowBulkActions", () => {
  it("keeps inline actions when the whole dock fits in one line", () => {
    expect(
      shouldOverflowBulkActions({
        availableWidth: 1264,
        summaryWidth: 330,
        scopeWidth: 89,
        actionsWidth: 489,
        collapseWidth: 70,
        gap: 14,
        padding: 26,
        border: 2,
      }),
    ).toBe(false);
  });

  it("moves actions into More when the inline dock would wrap", () => {
    expect(
      shouldOverflowBulkActions({
        availableWidth: 950,
        summaryWidth: 330,
        scopeWidth: 89,
        actionsWidth: 489,
        collapseWidth: 70,
        gap: 14,
        padding: 26,
        border: 2,
      }),
    ).toBe(true);
  });

  it("accounts for the collapse control and optional selection scope", () => {
    expect(
      shouldOverflowBulkActions({
        availableWidth: 500,
        summaryWidth: 200,
        actionsWidth: 200,
        collapseWidth: 70,
        gap: 14,
        padding: 26,
      }),
    ).toBe(true);
    expect(
      shouldOverflowBulkActions({
        availableWidth: 500,
        summaryWidth: 200,
        actionsWidth: 200,
        gap: 14,
        padding: 26,
      }),
    ).toBe(false);
  });
});

describe("bulk guide copy", () => {
  it("describes ready, loading, failed and empty list states", () => {
    expect(bulkGuideSubText({ state: "ready", objectNoun: "域名" })).toBe(
      "勾选行，或使用“选择范围”选择要操作的域名",
    );
    expect(bulkGuideSubText({ state: "ready", objectNoun: "账号", cardView: true })).toBe(
      "勾选卡片，或使用“选择范围”选择要操作的账号",
    );
    expect(bulkGuideSubText({ state: "loading", objectNoun: "域名" })).toBe(
      "正在读取列表，加载完成并选择域名后可用",
    );
    expect(bulkGuideSubText({ state: "error", objectNoun: "账号" })).toBe(
      "列表加载失败，重试并选择账号后可用",
    );
    expect(bulkGuideSubText({ state: "empty", objectNoun: "历史记录" })).toBe(
      "当前没有可选择的历史记录，调整或清除筛选后再选择",
    );
  });

  it("builds the shared disabled reason for guide actions", () => {
    expect(bulkGuideDisabledReason("域名")).toBe("请先选择域名");
    expect(bulkGuideDisabledReason("账号")).toBe("请先选择账号");
    expect(bulkGuideDisabledReason("历史记录")).toBe("请先选择历史记录");
  });
});

describe("table checkbox visibility protocol", () => {
  const cssPath = fileURLToPath(new URL("../src/styles.css", import.meta.url));
  const css = readFileSync(cssPath, "utf8");

  it("hides checkboxes by default without removing the 44px selection column", () => {
    expect(css).toMatch(/\.col-check\s*\{[^}]*width:\s*44px;/s);
    expect(css).toContain('.table-card[data-bulk-mode="false"] .row-check');
    expect(css).toContain('.table-card[data-bulk-mode="false"] .page-check');
    expect(css).toContain("opacity: 0;");
    expect(css).toContain("pointer-events: none;");
  });

  it("reveals checkboxes on keyboard focus and precise-pointer hover", () => {
    expect(css).toContain('.table-card[data-bulk-mode="false"] tbody tr:focus-within .row-check');
    expect(css).toContain('.table-card[data-bulk-mode="false"] thead tr:focus-within .page-check');
    expect(css).toContain("@media (hover: hover) and (pointer: fine)");
    expect(css).toContain('.table-card[data-bulk-mode="false"] tbody tr:hover .row-check');
    expect(css).toContain('.table-card[data-bulk-mode="false"] thead tr:hover .page-check');
    expect(css).toContain('.table-card[data-bulk-mode="false"] .data-card:hover .row-check');
  });

  it("marks expanded bulk action triggers like selection scope triggers", () => {
    expect(css).toContain('.bulk-action-trigger[aria-expanded="true"]');
    expect(css).toContain(".bulk-bar .bulk-collapse-trigger");
  });
});
