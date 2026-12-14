import { normalizeDomainName } from "@domain-dashboard/shared";

export interface ParsedDomainList {
  names: string[];
  total: number;
  duplicates: number;
}

/**
 * Parse the pasted domain list.
 *
 * Each line can be a single domain or a comma/space separated row. Empty lines
 * and `#` comments are ignored. `total` counts normalized entries before
 * deduplication, which is what the counter in the dialog shows.
 */
export function parseDomainList(text: string): ParsedDomainList {
  const tokens: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const withoutComment = line.split("#", 1)[0]?.trim() ?? "";
    if (!withoutComment) continue;
    for (const raw of withoutComment.split(/[\s,;]+/)) {
      const name = normalizeDomainName(raw);
      if (name) tokens.push(name);
    }
  }
  const names = [...new Set(tokens)];
  return {
    names,
    total: tokens.length,
    duplicates: tokens.length - names.length,
  };
}
