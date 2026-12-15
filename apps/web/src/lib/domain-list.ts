import { normalizeDomainName } from "@domain-dashboard/shared";

const MAX_MATCH_NAME_LENGTH = 300;
const COLUMN_SEPARATOR = /\t|,|;|\s+/;

/** Extract the first column of an imported file, one entry per line. */
export function extractFirstColumn(text: string): string {
  const rows: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const withoutComment = trimmed.replace(/\s+#.*$/, "").trim();
    if (!withoutComment) continue;
    const first = withoutComment.split(COLUMN_SEPARATOR, 1)[0]?.trim() ?? "";
    if (first) rows.push(first);
  }
  return rows.join("\n");
}

export interface ParsedDomainEntry {
  raw: string;
  cleaned: string | null;
}

export interface ParsedDomainList {
  /** Every raw entry with its normalized form, used by the before/after preview. */
  entries: ParsedDomainEntry[];
  /** Names sent to the match API for the current cleanup mode. */
  names: string[];
  /** Unique normalized names, regardless of the current cleanup mode. */
  cleanedNames: string[];
  /** Number of raw entries, including entries that cannot be normalized. */
  total: number;
  /** Duplicate entries among the names used by the current cleanup mode. */
  duplicates: number;
}

/**
 * Parse a pasted or imported domain list.
 *
 * Each line can be a single domain or a whitespace/comma/semicolon separated
 * row; tabs are treated as whitespace. Empty lines, `#` comment lines and
 * whitespace-prefixed inline `#` comments are ignored. When `cleanup` is off,
 * matching receives the raw entries unchanged; `entries` still carries the
 * normalized form for the preview.
 */
export function parseDomainList(text: string, cleanup = true): ParsedDomainList {
  const entries: ParsedDomainEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const withoutComment = trimmed.replace(/\s+#.*$/, "").trim();
    if (!withoutComment) continue;
    for (const raw of withoutComment.split(/[\s,;]+/)) {
      if (!raw) continue;
      entries.push({ raw, cleaned: normalizeDomainName(raw) });
    }
  }

  const cleanedCandidates = entries.flatMap((entry) => (entry.cleaned ? [entry.cleaned] : []));
  const activeCandidates = cleanup
    ? cleanedCandidates
    : entries.map((entry) => entry.raw).filter((name) => name.length <= MAX_MATCH_NAME_LENGTH);
  const names = [...new Set(activeCandidates)];
  return {
    entries,
    names,
    cleanedNames: [...new Set(cleanedCandidates)],
    total: entries.length,
    duplicates: activeCandidates.length - names.length,
  };
}
