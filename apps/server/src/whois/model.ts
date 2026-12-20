import type { WhoisBatchItem, WhoisItemStatus, WhoisSummary } from "@domain-dashboard/shared";

export const WHOIS_INTERRUPTED_MESSAGE = "服务重启导致任务中断，未完成该域名查询。";

export function emptyWhoisBatchItem(
  domain: string,
  status: WhoisItemStatus = "queued",
): WhoisBatchItem {
  return {
    domain,
    status,
    source: null,
    tld: null,
    unicodeName: null,
    punycodeName: null,
    registry: null,
    reseller: null,
    registrar: null,
    registrarIanaId: null,
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [],
    statusDetails: [],
    holdStatuses: [],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    dsRecords: [],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: null,
    durationMs: 0,
    cached: false,
    startedAt: null,
  };
}

export function summarizeWhoisItems(items: readonly WhoisBatchItem[]): WhoisSummary {
  let queued = 0;
  let running = 0;
  let registered = 0;
  let notRegistered = 0;
  let invalid = 0;
  let timeout = 0;
  let failed = 0;
  let cached = 0;
  for (const item of items) {
    switch (item.status) {
      case "queued":
        queued += 1;
        break;
      case "running":
        running += 1;
        break;
      case "registered":
        registered += 1;
        if (item.cached) cached += 1;
        break;
      case "not_registered":
        notRegistered += 1;
        if (item.cached) cached += 1;
        break;
      case "invalid":
        invalid += 1;
        break;
      case "timeout":
        timeout += 1;
        break;
      case "failed":
        failed += 1;
        break;
    }
  }
  return {
    total: items.length,
    completed: registered + notRegistered + invalid + timeout + failed,
    queued,
    running,
    registered,
    notRegistered,
    invalid,
    timeout,
    failed,
    cached,
  };
}
