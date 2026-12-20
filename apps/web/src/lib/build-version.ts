export const WEB_BUILD_ID_META_NAME = "web-build-id";

export interface MetaDocumentLike {
  querySelector(selector: string): { getAttribute(name: string): string | null } | null;
}

export function readPageWebBuildId(doc?: MetaDocumentLike | null): string | null {
  const target = doc === undefined ? (typeof document === "undefined" ? null : document) : doc;
  if (!target) return null;
  const content = target
    .querySelector(`meta[name="${WEB_BUILD_ID_META_NAME}"]`)
    ?.getAttribute("content")
    ?.trim();
  return content ? content : null;
}

export function isWebBuildOutdated(
  pageBuildId: string | null | undefined,
  serverBuildId: string | null | undefined,
): boolean {
  if (!pageBuildId || !serverBuildId) return false;
  return pageBuildId !== serverBuildId;
}
