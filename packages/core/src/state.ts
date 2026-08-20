import { JobStateError } from "./errors";
import type { JobStatus, RetryConfig } from "./types";
import { hash } from "./utils";

const transitions: Record<JobStatus, JobStatus[]> = {
  CREATED: ["QUEUED", "CANCELLED"],
  QUEUED: ["RUNNING", "PAUSED", "CANCELLED", "FAILED"],
  RUNNING: ["PAUSED", "COMPLETED", "FAILED", "CANCELLED"],
  PAUSED: ["QUEUED", "CANCELLED"],
  COMPLETED: ["QUEUED"],
  FAILED: ["QUEUED", "CANCELLED"],
  CANCELLED: [],
};

export function assertJobTransition(from: JobStatus, to: JobStatus): void {
  if (!transitions[from].includes(to)) {
    throw new JobStateError(`Cannot transition job from ${from} to ${to}`);
  }
}

export const semanticFingerprint = (value: unknown): string => hash(value);
export const sourceFingerprint = (source: string): string => hash(source);

export function retryDelay(attempt: number, config: RetryConfig, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined) return Math.min(Math.max(retryAfterMs, 0), config.maxDelayMs);
  const exponential = config.baseDelayMs * 2 ** Math.max(0, attempt - 1);
  return Math.min(config.maxDelayMs, exponential);
}
