export const MAX_DOMAIN_MATCH = 500;
export const MAX_REGISTRY_NAMESERVER_BATCH = 200;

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

export interface DomainSearchNormalization {
  /** Trimmed original input. */
  raw: string;
  /** Effective lower-case needle used for substring matching. */
  term: string;
  /** True only when normalization changed more than case or surrounding whitespace. */
  normalized: boolean;
}

/**
 * Normalize a domain-list search term or domain condition value.
 *
 * Reuses `normalizeDomainName` so URL forms such as `https://www.baidu.com`
 * match `baidu.com`. Invalid or empty-after-cleanup inputs keep the literal
 * lower-cased text instead of disappearing or broadening the filter.
 */
export function normalizeDomainSearch(value: string): DomainSearchNormalization {
  const raw = value.trim();
  if (!raw) return { raw, term: "", normalized: false };
  const normalizedName = normalizeDomainName(raw);
  const term = normalizedName ?? raw.toLowerCase();
  return {
    raw,
    term,
    normalized: term !== raw.toLowerCase(),
  };
}

const INVENTORY_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * Normalize a hostname used in an explicit provider inventory (for example Wix).
 *
 * Unlike normalizeDomainName, this never strips `www.` or URL parts: inventory
 * entries must be domain names already, so a pasted URL or subdomain is rejected
 * instead of silently becoming a different domain.
 */
export function normalizeInventoryDomain(value: string): string | null {
  const name = value.trim().toLowerCase().replace(/\.$/, "");
  if (!name || name.length > 253) return null;
  const labels = name.split(".");
  if (labels.length < 2 || !labels.every((label) => INVENTORY_LABEL.test(label))) return null;
  return name;
}

export function normalizeDomainInventory(values: string[]): {
  domains: string[];
  invalid: string[];
} {
  const domains: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const token = raw.trim();
    if (!token) continue;
    const normalized = normalizeInventoryDomain(token);
    if (!normalized) {
      invalid.push(token);
      continue;
    }
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    domains.push(normalized);
  }
  return { domains, invalid };
}

export function parseDomainInventoryText(text: string): {
  domains: string[];
  invalid: string[];
} {
  const tokens = text
    .split(/[\s,;|]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  return normalizeDomainInventory(tokens);
}
