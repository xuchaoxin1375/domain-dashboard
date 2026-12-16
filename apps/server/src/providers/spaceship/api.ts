import type { Credentials } from "../../security/credentials.js";

const DEFAULT_BASE_URL = "https://spaceship.dev/api/v1";
const REQUEST_TIMEOUT_MS = 20_000;

export interface SpaceshipNameservers {
  provider: "basic" | "custom";
  hosts?: string[];
}

export interface SpaceshipDomainItem {
  name: string;
  unicodeName: string | null;
  isPremium: boolean;
  autoRenew: boolean;
  registrationDate: string;
  expirationDate: string;
  lifecycleStatus: string;
  verificationStatus: string | null;
  eppStatuses: string[];
  suspensions: Array<{ reasonCode?: string }>;
  privacyProtection: { contactForm?: boolean; level?: string } | null;
  nameservers: SpaceshipNameservers | null;
  contacts?: Record<string, unknown>;
}

export interface SpaceshipDomainList {
  items: SpaceshipDomainItem[];
  total: number;
}

export class SpaceshipApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SpaceshipApiError";
  }
}

export function spaceshipBaseUrl(): string {
  return (process.env.SPACESHIP_API_BASE ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function errorCode(status: number): string {
  if (status === 401 || status === 403) return "PROVIDER_AUTH";
  if (status === 404) return "DOMAIN_NOT_FOUND";
  if (status === 422) return "PROVIDER_REJECTED";
  if (status === 429) return "PROVIDER_RATE_LIMITED";
  if (status >= 500) return "PROVIDER_ERROR";
  return "PROVIDER_ERROR";
}

function detailFromBody(body: string): string {
  if (!body.trim()) return "";
  try {
    const parsed = JSON.parse(body) as { detail?: unknown; message?: unknown; title?: unknown };
    if (typeof parsed.detail === "string") return parsed.detail;
    if (typeof parsed.message === "string") return parsed.message;
    if (typeof parsed.title === "string") return parsed.title;
  } catch {
    /* plain text body */
  }
  return body.slice(0, 300);
}

export async function spaceshipRequest<T>(
  credentials: Credentials,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Api-Key", credentials.apiKey);
  headers.set("X-Api-Secret", credentials.apiSecret);
  headers.set("Accept", "application/json");
  headers.set("User-Agent", "domain-dashboard/0.2.1");
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    response = await fetch(`${spaceshipBaseUrl()}${path}`, {
      ...init,
      headers,
      signal,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const message =
      error instanceof Error && error.name === "TimeoutError"
        ? "Spaceship API 请求超时。"
        : "无法连接 Spaceship API，请检查网络或代理。";
    throw new SpaceshipApiError(0, "PROVIDER_UNAVAILABLE", message);
  }

  const text = await response.text();
  if (!response.ok) {
    throw new SpaceshipApiError(
      response.status,
      errorCode(response.status),
      detailFromBody(text) || `Spaceship API 返回 ${response.status}。`,
    );
  }
  if (!text.trim()) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SpaceshipApiError(
      response.status,
      "PROVIDER_ERROR",
      "Spaceship API 返回了无法解析的响应。",
    );
  }
}
