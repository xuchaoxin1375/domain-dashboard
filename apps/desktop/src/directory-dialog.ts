import type { BrowserWindow, OpenDialogOptions } from "electron";

export interface DirectoryDialogResult {
  canceled: boolean;
  filePaths: string[];
}

export interface SelectDirectoryHandlerDependencies {
  isTrustedSender(event: unknown): boolean;
  getWindow(): BrowserWindow | null;
  showOpenDialog(
    window: BrowserWindow | null,
    options: OpenDialogOptions,
  ): Promise<DirectoryDialogResult>;
}

export function buildDirectoryDialogOptions(input?: unknown): OpenDialogOptions {
  const defaultPath =
    input &&
    typeof input === "object" &&
    "defaultPath" in input &&
    typeof input.defaultPath === "string" &&
    input.defaultPath.trim()
      ? input.defaultPath.trim()
      : undefined;
  return {
    title: "选择配置文件目录",
    properties: ["openDirectory"],
    ...(defaultPath ? { defaultPath } : {}),
  };
}

export function selectedDirectoryPath(result: DirectoryDialogResult): string | null {
  if (result.canceled) return null;
  const picked = result.filePaths.find(
    (item) => typeof item === "string" && item.trim().length > 0,
  );
  return picked ?? null;
}

export function createSelectDirectoryHandler(deps: SelectDirectoryHandlerDependencies) {
  return async (event: unknown, options?: unknown): Promise<string | null> => {
    if (!deps.isTrustedSender(event)) throw new Error("不受信任的桌面桥调用来源。");
    const result = await deps.showOpenDialog(
      deps.getWindow(),
      buildDirectoryDialogOptions(options),
    );
    return selectedDirectoryPath(result);
  };
}
