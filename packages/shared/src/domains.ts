export const MAX_DOMAIN_MATCH = 500;

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const WWW_PREFIX = /^www\./;
const WRAPPING_QUOTES = /^["'`]+|["'`]+$/g;

/**
 * Normalize a pasted or imported domain entry for exact matching.
 *
 * Handles the common spreadsheet and URL forms: wrapping quotes, `https://`,
 * a leading `www.`, a path, query or fragment, a port, uppercase letters and a
 * trailing dot. `www.` is only stripped when the remaining name still contains
 * a dot, so `www.com` stays intact and deeper subdomains are not collapsed.
 */
export function normalizeDomainName(value: string): string | null {
  let name = value.trim().toLowerCase();
  if (!name) return null;
  name = name.replace(WRAPPING_QUOTES, "").trim();
  if (!name) return null;
  name = name.replace(SCHEME, "").replace(/^\/\//, "");
  name = name.split(/[/?#]/, 1)[0] ?? "";
  name = name.replace(/\.$/, "").replace(/:\d+$/, "");
  if (WWW_PREFIX.test(name)) {
    const bare = name.slice(4);
    if (bare.includes(".")) name = bare;
  }
  if (!name || name.length > 253 || /\s/.test(name)) return null;
  return name;
}
