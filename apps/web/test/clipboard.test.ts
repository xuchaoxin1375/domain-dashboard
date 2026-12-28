import { describe, expect, it, vi } from "vitest";
import { copyText } from "../src/lib/clipboard.js";

function fakeDocument(execCommandResult: boolean) {
  const calls = {
    appended: 0,
    removed: 0,
    focused: 0,
    selected: 0,
    selectedRange: null as [number, number] | null,
    execCommands: [] as string[],
  };
  const textarea = {
    value: "",
    style: {} as CSSStyleDeclaration,
    setAttribute: vi.fn(),
    focus: vi.fn(),
    select: vi.fn(() => {
      calls.selected++;
    }),
    setSelectionRange: vi.fn((start: number, end: number) => {
      calls.selectedRange = [start, end];
    }),
    remove: vi.fn(() => {
      calls.removed++;
    }),
  };
  const activeElement = {
    focus: vi.fn(() => {
      calls.focused++;
    }),
  };
  const doc = {
    body: {
      appendChild: vi.fn(() => {
        calls.appended++;
      }),
    },
    activeElement,
    createElement: vi.fn(() => textarea),
    execCommand: vi.fn((command: string) => {
      calls.execCommands.push(command);
      return execCommandResult;
    }),
  } as unknown as Document;
  return { doc, textarea, calls };
}

describe("copyText", () => {
  it("uses the async Clipboard API when available", async () => {
    const writeText = vi.fn(async () => {});
    await expect(
      copyText("example.com", { clipboard: { writeText }, document: null }),
    ).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("example.com");
  });

  it("falls back to a hidden textarea when the Clipboard API rejects", async () => {
    const writeText = vi.fn(async () => {
      throw new Error("NotAllowedError");
    });
    const { doc, textarea, calls } = fakeDocument(true);
    await expect(
      copyText("example.com", { clipboard: { writeText }, document: doc }),
    ).resolves.toBe(true);
    expect(textarea.value).toBe("example.com");
    expect(textarea.setAttribute).toHaveBeenCalledWith("readonly", "");
    expect(textarea.setAttribute).toHaveBeenCalledWith("aria-hidden", "true");
    expect(calls.appended).toBe(1);
    expect(calls.selected).toBe(1);
    expect(calls.selectedRange).toEqual([0, "example.com".length]);
    expect(calls.execCommands).toEqual(["copy"]);
    expect(calls.removed).toBe(1);
    expect(calls.focused).toBe(1);
  });

  it("also falls back when navigator.clipboard is unavailable", async () => {
    const { doc, calls } = fakeDocument(true);
    await expect(copyText("example.com", { clipboard: null, document: doc })).resolves.toBe(true);
    expect(calls.execCommands).toEqual(["copy"]);
  });

  it("returns false when both copy paths fail", async () => {
    const writeText = vi.fn(async () => {
      throw new Error("denied");
    });
    const { doc, calls } = fakeDocument(false);
    await expect(
      copyText("example.com", { clipboard: { writeText }, document: doc }),
    ).resolves.toBe(false);
    expect(calls.removed).toBe(1);
    await expect(copyText("example.com", { clipboard: null, document: null })).resolves.toBe(false);
  });
});
