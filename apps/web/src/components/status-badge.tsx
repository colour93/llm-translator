import type { BatchStatus, JobStatus } from "@loc/core";
import { Badge } from "@/components/ui/badge";

const labels: Record<JobStatus | BatchStatus, string> = {
  CREATED: "Created",
  QUEUED: "Queued",
  RUNNING: "Running",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  PENDING: "Pending",
  PARTIAL: "Partial",
  RETRYING: "Retrying",
};

export function StatusBadge({ status }: { status: JobStatus | BatchStatus }) {
  const variant =
    status === "FAILED" || status === "CANCELLED"
      ? "destructive"
      : status === "RUNNING" || status === "COMPLETED"
        ? "default"
        : "secondary";
  return <Badge variant={variant}>{labels[status]}</Badge>;
}
