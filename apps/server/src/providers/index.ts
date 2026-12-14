import {
  MOCK_CAPABILITIES,
  PROVIDER_AVAILABILITY,
  PROVIDER_INTEGRATIONS,
  type ProviderCapabilities,
  type ProviderId,
  SPACESHIP_CAPABILITIES,
} from "@domain-dashboard/shared";
import { MockProvider } from "./mock/mock.js";
import { SpaceshipProvider } from "./spaceship/spaceship.js";
import type { ProviderAdapter } from "./types.js";

export function assertProviderAvailable(provider: ProviderId): void {
  if (!PROVIDER_AVAILABILITY[provider].available) {
    throw new Error(PROVIDER_AVAILABILITY[provider].reason ?? "Provider is not available.");
  }
}

export function isLiveProvider(provider: ProviderId): boolean {
  return PROVIDER_INTEGRATIONS[provider] === "live";
}

export function providerCapabilities(provider: ProviderId): ProviderCapabilities {
  return isLiveProvider(provider) ? SPACESHIP_CAPABILITIES : MOCK_CAPABILITIES;
}

export function createProvider(
  provider: ProviderId,
  kind: "live" | "mock" = "mock",
): ProviderAdapter {
  assertProviderAvailable(provider);
  if (kind === "live" && provider === "spaceship") return new SpaceshipProvider();
  return new MockProvider(provider);
}
