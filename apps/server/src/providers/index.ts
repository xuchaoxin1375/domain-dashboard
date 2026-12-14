import {
  HOSTINGER_CAPABILITIES,
  MOCK_CAPABILITIES,
  PROVIDER_AVAILABILITY,
  PROVIDER_INTEGRATIONS,
  type ProviderCapabilities,
  type ProviderId,
  SPACESHIP_CAPABILITIES,
} from "@domain-dashboard/shared";
import { HostingerProvider } from "./hostinger/hostinger.js";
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
  if (!isLiveProvider(provider)) return MOCK_CAPABILITIES;
  return provider === "hostinger" ? HOSTINGER_CAPABILITIES : SPACESHIP_CAPABILITIES;
}

export function createProvider(
  provider: ProviderId,
  kind: "live" | "mock" = "mock",
): ProviderAdapter {
  assertProviderAvailable(provider);
  if (kind === "live") {
    if (provider === "spaceship") return new SpaceshipProvider();
    if (provider === "hostinger") return new HostingerProvider();
  }
  return new MockProvider(provider);
}
