import { type NormalizedStatus, STATUS_LABELS } from "@domain-dashboard/shared";

export function StatusBadge({ status }: { status: NormalizedStatus }) {
  return (
    <span className={`status status-${status}`}>
      <span className="status-dot" />
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
