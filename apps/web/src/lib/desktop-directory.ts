export function hasDesktopDirectoryPicker(): boolean {
  if (typeof window === "undefined") return false;
  const bridge = window.ddDesktop as unknown;
  if (!bridge || typeof bridge !== "object") return false;
  const candidate = bridge as { host?: unknown; selectDirectory?: unknown };
  return candidate.host === "electron" && typeof candidate.selectDirectory === "function";
}

export async function pickDesktopDirectory(defaultPath?: string): Promise<string | null> {
  if (!hasDesktopDirectoryPicker()) return null;
  const bridge = window.ddDesktop as unknown as {
    selectDirectory: (options?: { defaultPath?: string }) => Promise<unknown>;
  };
  const normalizedDefault =
    typeof defaultPath === "string" && defaultPath.trim() ? defaultPath.trim() : undefined;
  const result = await bridge.selectDirectory(
    normalizedDefault ? { defaultPath: normalizedDefault } : {},
  );
  if (typeof result !== "string") return null;
  const picked = result.trim();
  return picked ? picked : null;
}
