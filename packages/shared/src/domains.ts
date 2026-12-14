export const MAX_DOMAIN_MATCH = 500;

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const WRAPPING_QUOTES = /^["'`]+|["'`]+$/g;

/**
 * Normalize a pasted domain entry for exact matching.
 *
 * Handles the common spreadsheet forms: wrapping quotes, `https://`, a path,
 * query or fragment, a port, uppercase letters and a trailing dot. It does not
 * strip `www.` or collapse subdomains; those can silently select the wrong
 * registered domain.
 */
export function normalizeDomainName(value: string): string | null {
  let name = value.trim().toLowerCase();
  if (!name) return null;
  name = name.replace(WRAPPING_QUOTES, "").trim();
  if (!name) return null;
  name = name.replace(SCHEME, "").replace(/^\/\//, "");
  name = name.split(/[/?#]/, 1)[0] ?? "";
  name = name.replace(/\.$/, "").replace(/:\d+$/, "");
  if (!name || name.length > 253 || /\s/.test(name)) return null;
  return name;
}
