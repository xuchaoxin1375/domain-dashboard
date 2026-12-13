interface StatCardProps {
  label: string;
  value: number;
  hint?: string;
  tone?: "default" | "warn" | "danger" | "neutral";
}

const TONE_CLASSES = {
  default: "text-slate-900",
  warn: "text-amber-700",
  danger: "text-rose-700",
  neutral: "text-slate-700",
};

export function StatCard({ label, value, hint, tone = "default" }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-semibold tabular-nums ${TONE_CLASSES[tone]}`}>
        {value.toLocaleString("zh-CN")}
      </p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
