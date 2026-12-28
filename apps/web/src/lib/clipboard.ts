export interface CopyTextDependencies {
  clipboard?: { writeText?: (text: string) => Promise<void> } | null;
  document?: Document | null;
}

/**
 * Copy text with the async Clipboard API and fall back to a temporary
 * textarea + execCommand for non-secure contexts such as LAN HTTP.
 */
export async function copyText(
  text: string,
  dependencies: CopyTextDependencies = {},
): Promise<boolean> {
  const clipboard =
    dependencies.clipboard === undefined
      ? typeof navigator !== "undefined"
        ? navigator.clipboard
        : undefined
      : dependencies.clipboard;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path when permission is denied or unavailable.
    }
  }

  const documentRef =
    dependencies.document === undefined
      ? typeof document !== "undefined"
        ? document
        : null
      : dependencies.document;
  if (!documentRef?.body) return false;

  const textarea = documentRef.createElement("textarea");
  const activeElement = documentRef.activeElement as HTMLElement | null;
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.setAttribute("aria-hidden", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  documentRef.body.appendChild(textarea);
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    if (typeof documentRef.execCommand !== "function") return false;
    return documentRef.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
    activeElement?.focus?.({ preventScroll: true });
  }
}
