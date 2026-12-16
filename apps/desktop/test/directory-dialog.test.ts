import { describe, expect, it, vi } from "vitest";
import {
  buildDirectoryDialogOptions,
  createSelectDirectoryHandler,
  selectedDirectoryPath,
} from "../src/directory-dialog.js";

describe("desktop directory dialog helpers", () => {
  it("builds an openDirectory dialog with an optional trimmed defaultPath", () => {
    expect(buildDirectoryDialogOptions()).toEqual({
      title: "选择配置文件目录",
      properties: ["openDirectory"],
    });
    expect(buildDirectoryDialogOptions({ defaultPath: "  C:/Users/Example  " })).toEqual({
      title: "选择配置文件目录",
      properties: ["openDirectory"],
      defaultPath: "C:/Users/Example",
    });
    expect(buildDirectoryDialogOptions({ defaultPath: "   " })).toEqual({
      title: "选择配置文件目录",
      properties: ["openDirectory"],
    });
    expect(buildDirectoryDialogOptions({ defaultPath: 123 })).toEqual({
      title: "选择配置文件目录",
      properties: ["openDirectory"],
    });
  });

  it("returns null when cancelled and otherwise the first non-empty selected path", () => {
    expect(selectedDirectoryPath({ canceled: true, filePaths: ["C:/selected"] })).toBeNull();
    expect(selectedDirectoryPath({ canceled: false, filePaths: [] })).toBeNull();
    expect(selectedDirectoryPath({ canceled: false, filePaths: ["  ", "C:/selected"] })).toBe(
      "C:/selected",
    );
    expect(selectedDirectoryPath({ canceled: false, filePaths: ["C:/selected"] })).toBe(
      "C:/selected",
    );
  });

  it("rejects untrusted callers without opening the dialog", async () => {
    const showOpenDialog = vi.fn(async () => ({ canceled: false, filePaths: ["C:/x"] }));
    const handler = createSelectDirectoryHandler({
      isTrustedSender: () => false,
      getWindow: () => null,
      showOpenDialog,
    });
    await expect(handler({}, {})).rejects.toThrow("不受信任的桌面桥调用来源");
    expect(showOpenDialog).not.toHaveBeenCalled();
  });

  it("opens the dialog with the parent window and normalized options", async () => {
    const window = {} as never;
    const showOpenDialog = vi
      .fn()
      .mockResolvedValueOnce({ canceled: false, filePaths: ["C:/picked"] })
      .mockResolvedValueOnce({ canceled: true, filePaths: ["C:/ignored"] });
    const handler = createSelectDirectoryHandler({
      isTrustedSender: () => true,
      getWindow: () => window,
      showOpenDialog,
    });
    expect(await handler({}, { defaultPath: " C:/start " })).toBe("C:/picked");
    expect(showOpenDialog).toHaveBeenNthCalledWith(1, window, {
      title: "选择配置文件目录",
      properties: ["openDirectory"],
      defaultPath: "C:/start",
    });
    expect(await handler({}, {})).toBeNull();
    expect(showOpenDialog).toHaveBeenNthCalledWith(2, window, {
      title: "选择配置文件目录",
      properties: ["openDirectory"],
    });
  });
});
