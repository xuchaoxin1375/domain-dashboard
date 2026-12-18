import type { WhoisLookupResult, WhoisSource } from "@domain-dashboard/shared";

interface RegistryReferenceMeta {
  source: WhoisSource | null;
  fetchedAt: string | null;
  cached: boolean;
}

export type RegistryNameserverReference =
  | (RegistryReferenceMeta & { kind: "available"; hosts: string[] })
  | (RegistryReferenceMeta & { kind: "empty" })
  | (RegistryReferenceMeta & { kind: "not_registered" })
  | (RegistryReferenceMeta & {
      kind: "unavailable";
      message: string;
      errorCode: string | null;
    });

export function needsRegistryNameserverReference(
  flags: Record<string, unknown> | null | undefined,
): boolean {
  return flags?.nameserversKnown === false;
}

function defaultUnavailableMessage(status: WhoisLookupResult["status"]): string {
  switch (status) {
    case "timeout":
      return "注册局查询超时，请稍后重试。";
    case "invalid":
      return "无法查询该域名的注册局数据。";
    default:
      return "注册局查询失败，请稍后重试。";
  }
}

export function describeRegistryNameserverReference(
  result: WhoisLookupResult | null,
  errorMessage: string,
): RegistryNameserverReference | null {
  if (result) {
    const meta: RegistryReferenceMeta = {
      source: result.source,
      fetchedAt: result.fetchedAt,
      cached: result.cached,
    };
    if (result.status === "registered") {
      const hosts = [
        ...new Set(
          (result.nameserverDetails.length > 0
            ? result.nameserverDetails.map((detail) => detail.host)
            : result.nameservers
          ).filter(Boolean),
        ),
      ];
      return hosts.length > 0 ? { kind: "available", hosts, ...meta } : { kind: "empty", ...meta };
    }
    if (result.status === "not_registered") {
      return { kind: "not_registered", ...meta };
    }
    return {
      kind: "unavailable",
      ...meta,
      message: result.errorMessage ?? defaultUnavailableMessage(result.status),
      errorCode: result.errorCode,
    };
  }
  if (errorMessage) {
    return {
      kind: "unavailable",
      source: null,
      fetchedAt: null,
      cached: false,
      message: errorMessage,
      errorCode: null,
    };
  }
  return null;
}
