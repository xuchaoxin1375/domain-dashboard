import type { NameserverBatchStatusValue } from "@domain-dashboard/shared";
import { BATCH_STATUS_CLASS, BATCH_STATUS_LABELS } from "../lib/nameserver-batches.js";

export function BatchStatusBadge({ status }: { status: NameserverBatchStatusValue }) {
  return (
    <span className={`status ${BATCH_STATUS_CLASS[status]}`}>
      <span className="status-dot" />
      {BATCH_STATUS_LABELS[status]}
    </span>
  );
}
