import type { WhoisBatchItem, WhoisJob } from "@domain-dashboard/shared";

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function dateOnly(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

function optionalBoolean(value: boolean | null): string {
  return value === null ? "" : value ? "true" : "false";
}

function statusDetailsText(item: WhoisBatchItem): string {
  return item.statusDetails
    .map((detail) =>
      detail.description ? `${detail.status}: ${detail.description}` : detail.status,
    )
    .join("; ");
}

function nameserverIpsText(item: WhoisBatchItem): string {
  return item.nameserverDetails
    .filter((detail) => detail.ipv4.length > 0 || detail.ipv6.length > 0)
    .map((detail) => `${detail.host} [${[...detail.ipv4, ...detail.ipv6].join(", ")}]`)
    .join("; ");
}

function dsRecordsText(item: WhoisBatchItem): string {
  return item.dsRecords
    .map((record) =>
      [
        record.keyTag ?? "",
        record.algorithm ?? "",
        record.digestType ?? "",
        record.digest ?? "",
      ].join("/"),
    )
    .join("; ");
}

function attemptsText(item: WhoisBatchItem): string {
  return item.attempts
    .map((attempt) => {
      const outcome = attempt.ok ? "ok" : (attempt.errorCode ?? "error");
      const stage = attempt.stage ? `/${attempt.stage}` : "";
      const partial = attempt.partial ? "/partial" : "";
      return `${attempt.phase}@${attempt.server}:${outcome}:${attempt.durationMs}ms${stage}${partial}`;
    })
    .join("; ");
}

export function whoisJobCsv(job: WhoisJob, options: { domains?: readonly string[] } = {}): string {
  const requested = options.domains && options.domains.length > 0 ? new Set(options.domains) : null;
  const header = [
    "domain",
    "status",
    "source",
    "tld",
    "registry",
    "reseller",
    "registrar",
    "registrar_iana_id",
    "registrar_url",
    "registrar_email",
    "registrar_phone",
    "registrar_address",
    "statuses",
    "status_details",
    "created_at",
    "updated_at",
    "expires_at",
    "deletion_at",
    "transfer_lock",
    "nameservers",
    "nameserver_ips",
    "dnssec",
    "ds_records",
    "privacy_enabled",
    "abuse_email",
    "whois_server",
    "rdap_servers",
    "attempts",
    "error_code",
    "error_message",
    "warnings",
    "fetched_at",
    "duration_ms",
    "cached",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const item of job.items) {
    if (requested && !requested.has(item.domain)) continue;
    lines.push(
      [
        item.domain,
        item.status,
        item.source ?? "",
        item.tld ?? "",
        item.registry ?? "",
        item.reseller ?? "",
        item.registrar ?? "",
        item.registrarIanaId ?? "",
        item.registrarUrl ?? "",
        item.registrarEmail ?? "",
        item.registrarPhone ?? "",
        item.registrarAddress ?? "",
        item.statuses.join("; "),
        statusDetailsText(item),
        dateOnly(item.createdAt),
        dateOnly(item.updatedAt),
        dateOnly(item.expiresAt),
        dateOnly(item.deletionDate),
        optionalBoolean(item.transferLock),
        item.nameservers.join("; "),
        nameserverIpsText(item),
        optionalBoolean(item.dnssec),
        dsRecordsText(item),
        optionalBoolean(item.privacyEnabled),
        item.abuseEmail ?? "",
        item.whoisServer ?? "",
        item.rdapServers.join("; "),
        attemptsText(item),
        item.errorCode ?? "",
        item.errorMessage ?? "",
        item.warnings.join("; "),
        item.fetchedAt ?? "",
        item.durationMs,
        item.cached ? "true" : "false",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function whoisCsvFilename(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`;
  return `domain-dashboard_whois_${stamp}.csv`;
}
