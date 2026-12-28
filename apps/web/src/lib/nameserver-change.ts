import { MAX_NAMESERVER_SELECTION, type OperationItem } from "@domain-dashboard/shared";

export interface NameserverChangeLocationState {
  selectDomainIds?: string[];
  openNameserverChange?: boolean;
}

export interface ParsedNameserverChangeSeed {
  domainIds: string[];
  open: boolean;
}

/**
 * Parse one-shot navigation state used when jumping from a batch to the domains list.
 * Keeps the payload out of the URL (500 UUIDs would exceed default header limits).
 */
export function parseNameserverChangeLocationState(state: unknown): ParsedNameserverChangeSeed {
  if (!state || typeof state !== "object") return { domainIds: [], open: false };
  const record = state as Record<string, unknown>;
  const raw = Array.isArray(record.selectDomainIds) ? record.selectDomainIds : [];
  const domainIds = [
    ...new Set(
      raw.filter((value): value is string => typeof value === "string" && value.trim().length > 0),
    ),
  ].slice(0, MAX_NAMESERVER_SELECTION);
  return {
    domainIds,
    open: record.openNameserverChange === true && domainIds.length > 0,
  };
}

/** Failed, unknown and skipped items are eligible for a retry run, in result order. */
export function retryableDomainIds(
  items: ReadonlyArray<Pick<OperationItem, "status" | "domainId">>,
): string[] {
  return items
    .filter(
      (item) => item.status === "failed" || item.status === "unknown" || item.status === "skipped",
    )
    .map((item) => item.domainId)
    .filter((value): value is string => Boolean(value));
}
