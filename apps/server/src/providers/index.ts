import { PROVIDER_AVAILABILITY, type ProviderId } from "@domain-dashboard/shared";
import { MockProvider } from "./mock/mock.js";
import type { ProviderAdapter } from "./types.js";

export function assertProviderAvailable(provider: ProviderId): void {
  if (!PROVIDER_AVAILABILITY[provider].available) {
    throw new Error(PROVIDER_AVAILABILITY[provider].reason ?? "Provider is not available.");
  }
}

export function createProvider(provider: ProviderId): ProviderAdapter {
  assertProviderAvailable(provider);
  return new MockProvider(provider);
}
