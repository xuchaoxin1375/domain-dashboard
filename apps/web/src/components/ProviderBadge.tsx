import { PROVIDER_LABELS, type ProviderId } from "@domain-dashboard/shared";

const PROVIDER_CLASSES: Record<ProviderId, string> = {
  spaceship: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  hostinger: "bg-orange-50 text-orange-700 ring-orange-200",
  openprovider: "bg-teal-50 text-teal-700 ring-teal-200",
  westcn: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  truehost: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function ProviderBadge({ provider }: { provider: ProviderId }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${PROVIDER_CLASSES[provider]}`}
    >
      {PROVIDER_LABELS[provider]}
    </span>
  );
}
