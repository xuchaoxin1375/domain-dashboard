import {
  DYNADOT_CAPABILITIES,
  HOSTINGER_CAPABILITIES,
  MOCK_CAPABILITIES,
  NAMESILO_CAPABILITIES,
  OPENPROVIDER_CAPABILITIES,
  PROVIDER_AVAILABILITY,
  PROVIDER_INTEGRATIONS,
  type ProviderCapabilities,
  type ProviderId,
  SPACESHIP_CAPABILITIES,
  ULTAHOST_CAPABILITIES,
  WIX_CAPABILITIES,
} from "@domain-dashboard/shared";
import { DynadotProvider } from "./dynadot/dynadot.js";
import { HostingerProvider } from "./hostinger/hostinger.js";
import { MockProvider } from "./mock/mock.js";
import { NamesiloProvider } from "./namesilo/namesilo.js";
import { OpenProviderProvider } from "./openprovider/openprovider.js";
import { SpaceshipProvider } from "./spaceship/spaceship.js";
import type { ProviderAdapter } from "./types.js";
import { UltahostProvider } from "./ultahost/ultahost.js";
import { WixProvider } from "./wix/wix.js";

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
  if (provider === "hostinger") return HOSTINGER_CAPABILITIES;
  if (provider === "openprovider") return OPENPROVIDER_CAPABILITIES;
  if (provider === "namesilo") return NAMESILO_CAPABILITIES;
  if (provider === "wix") return WIX_CAPABILITIES;
  if (provider === "ultahost") return ULTAHOST_CAPABILITIES;
  if (provider === "dynadot") return DYNADOT_CAPABILITIES;
  return SPACESHIP_CAPABILITIES;
}

export function createProvider(
  provider: ProviderId,
  kind: "live" | "mock" = "mock",
): ProviderAdapter {
  assertProviderAvailable(provider);
  if (kind === "live") {
    if (provider === "spaceship") return new SpaceshipProvider();
    if (provider === "hostinger") return new HostingerProvider();
    if (provider === "openprovider") return new OpenProviderProvider();
    if (provider === "namesilo") return new NamesiloProvider();
    if (provider === "wix") return new WixProvider();
    if (provider === "ultahost") return new UltahostProvider();
    if (provider === "dynadot") return new DynadotProvider();
  }
  return new MockProvider(provider);
}
