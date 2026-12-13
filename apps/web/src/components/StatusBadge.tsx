import { type NormalizedStatus, STATUS_LABELS, STATUS_TONES } from "@domain-dashboard/shared";

type StatusTone = "ok" | "warn" | "danger" | "neutral";

const TONE_CLASSES: Record<StatusTone, string> = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warn: "bg-amber-50 text-amber-700 ring-amber-200",
  danger: "bg-rose-50 text-rose-700 ring-rose-200",
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
};

export function StatusBadge({ status }: { status: NormalizedStatus }) {
  const tone: StatusTone = STATUS_TONES[status];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE_CLASSES[tone]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
