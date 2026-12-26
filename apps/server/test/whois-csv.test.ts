import type { WhoisJob } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import { whoisCsvFilename, whoisJobCsv } from "../src/whois/csv.js";

function makeJob(): WhoisJob {
  const base = {
    source: "rdap" as const,
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Example Registry",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: "376",
    registrarUrl: "https://registrar.example.com",
    registrarEmail: "support@registrar.example.com",
    registrarPhone: "555-0100",
    registrarAddress: "1 Example Way, Exampleville, CA 90001, United States",
    statuses: ["clientTransferProhibited"],
    statusDetails: [
      {
        status: "clientTransferProhibited",
        description: "Transfer prohibited by registrar",
        raw: "client transfer prohibited",
      },
    ],
    holdStatuses: [],
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: null,
    expiresAt: "2027-01-01T00:00:00.000Z",
    deletionDate: null,
    transferLock: true,
    nameservers: ["ns1.example.com", "ns2.example.com"],
    nameserverDetails: [
      { host: "ns1.example.com", ipv4: ["192.0.2.1"], ipv6: ["2001:db8::1"] },
      { host: "ns2.example.com", ipv4: [], ipv6: [] },
    ],
    dnssec: true,
    dsRecords: [{ keyTag: 12345, algorithm: 13, digestType: 2, digest: "ABCDEF012345" }],
    privacyEnabled: false,
    abuseEmail: "abuse@example.com",
    whoisServer: "whois.example.com",
    rdapServers: ["https://rdap.example.com/"],
    attempts: [
      {
        phase: "rdap" as const,
        server: "https://rdap.example.com/",
        ok: true,
        durationMs: 120,
        errorCode: null,
        error: null,
        stage: null,
        partial: false,
      },
    ],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: "2026-12-15T08:00:00.000Z",
    durationMs: 120,
    cached: false,
    startedAt: "2026-12-15T08:00:00.000Z",
  };
  return {
    id: "job-1",
    status: "completed",
    concurrency: 2,
    createdAt: "2026-12-15T08:00:00.000Z",
    startedAt: "2026-12-15T08:00:00.000Z",
    finishedAt: "2026-12-15T08:00:05.000Z",
    summary: {
      total: 2,
      completed: 2,
      queued: 0,
      running: 0,
      registered: 1,
      notRegistered: 0,
      invalid: 0,
      timeout: 0,
      failed: 1,
      cached: 0,
    },
    items: [
      { ...base, domain: "example.com", status: "registered" },
      {
        ...base,
        domain: "evil.com",
        status: "failed",
        source: null,
        tld: null,
        registry: null,
        reseller: null,
        registrar: "=cmd|' /C calc'!A0",
        registrarIanaId: null,
        registrarUrl: null,
        registrarEmail: null,
        registrarPhone: null,
        registrarAddress: null,
        statuses: [],
        statusDetails: [],
        nameservers: [],
        nameserverDetails: [],
        createdAt: null,
        expiresAt: null,
        transferLock: null,
        dnssec: null,
        dsRecords: [],
        privacyEnabled: null,
        abuseEmail: null,
        whoisServer: null,
        rdapServers: [],
        attempts: [
          {
            phase: "whois" as const,
            server: "whois.example.com",
            ok: false,
            durationMs: 42,
            errorCode: "blocked",
            error: "blocked",
            stage: "read" as const,
            partial: false,
          },
        ],
        errorCode: "blocked",
        errorMessage: '拒绝访问, 含"引号"\n第二行',
        fetchedAt: "2026-12-15T08:00:02.000Z",
        durationMs: 42,
        cached: false,
      },
    ],
  };
}

describe("whoisJobCsv", () => {
  it("builds an export filename with the source and local minute stamp", () => {
    const now = new Date(2026, 11, 15, 8, 7, 30);
    expect(whoisCsvFilename(now)).toBe("domain-dashboard_whois_2026-12-15_0807.csv");
  });

  it("exports BOM CSV with normalized columns and date-only dates", () => {
    const csv = whoisJobCsv(makeJob());
    expect(
      csv.startsWith(
        "\uFEFFdomain,status,source,tld,registry,reseller,registrar,registrar_iana_id,registrar_url,registrar_email,registrar_phone,registrar_address,statuses,status_details,created_at,updated_at,expires_at,deletion_at,transfer_lock,nameservers,nameserver_ips,dnssec,ds_records,privacy_enabled,abuse_email,whois_server,rdap_servers,attempts,error_code,error_message,warnings,fetched_at,duration_ms,cached\n",
      ),
    ).toBe(true);
    expect(csv).toContain(
      'example.com,registered,rdap,com,Example Registry,,Example Registrar,376,https://registrar.example.com,support@registrar.example.com,555-0100,"1 Example Way, Exampleville, CA 90001, United States",clientTransferProhibited,clientTransferProhibited: Transfer prohibited by registrar,2020-01-01,,2027-01-01,,true,ns1.example.com; ns2.example.com,"ns1.example.com [192.0.2.1, 2001:db8::1]",true,12345/13/2/ABCDEF012345,false,abuse@example.com,whois.example.com,https://rdap.example.com/,rdap@https://rdap.example.com/:ok:120ms,,,,2026-12-15T08:00:00.000Z,120,false',
    );
    expect(csv).toContain(",120,false\n");
    expect(csv).not.toContain("raw_response");
  });

  it("escapes quotes, commas and newlines and guards formula injection", () => {
    const csv = whoisJobCsv(makeJob());
    expect(csv).toContain("'=cmd|' /C calc'!A0");
    expect(csv).toContain('"拒绝访问, 含""引号""\n第二行"');
    expect(csv).toContain("whois@whois.example.com:blocked:42ms/read");
    expect(csv.split("\n")[2]).toContain("evil.com,failed,");
  });

  it("exports only requested domains in task order with the same header and protection", () => {
    const job = makeJob();
    const first = job.items[0];
    if (first) job.items.push({ ...first, domain: "third.com" });
    const csv = whoisJobCsv(job, { domains: ["third.com", "example.com"] });
    expect(
      csv.startsWith(
        "\uFEFFdomain,status,source,tld,registry,reseller,registrar,registrar_iana_id,registrar_url,registrar_email,registrar_phone,registrar_address,statuses,status_details,created_at,updated_at,expires_at,deletion_at,transfer_lock,nameservers,nameserver_ips,dnssec,ds_records,privacy_enabled,abuse_email,whois_server,rdap_servers,attempts,error_code,error_message,warnings,fetched_at,duration_ms,cached\n",
      ),
    ).toBe(true);
    const dataLines = csv.trimEnd().split("\n").slice(1);
    expect(dataLines).toHaveLength(2);
    expect(dataLines[0]).toContain("example.com,registered");
    expect(dataLines[1]).toContain("third.com,registered");
    expect(csv).not.toContain("evil.com");
    expect(csv).not.toContain("raw_response");
  });
});
