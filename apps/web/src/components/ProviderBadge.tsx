import { PROVIDER_LABELS, PROVIDER_SHORT, type ProviderId } from "@domain-dashboard/shared";

export function ProviderBadge({ provider }: { provider: ProviderId }) {
  return (
    <span className={`provider-badge provider-${provider}`}>
      <span className="provider-mark">{PROVIDER_SHORT[provider]}</span>
      {PROVIDER_LABELS[provider]}
    </span>
  );
}
