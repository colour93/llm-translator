import { useEffect, useRef } from "react";
import { useSWRConfig } from "swr";

export function useJobStream(jobId: string | undefined): void {
  const { mutate } = useSWRConfig();
  const dirty = useRef(new Set<string>());
  const frame = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!jobId) return;
    const flush = (): void => {
      frame.current = undefined;
      const keys = [...dirty.current];
      dirty.current.clear();
      for (const key of keys) void mutate(key);
    };
    const mark = (key: string): void => {
      dirty.current.add(key);
      frame.current ??= window.requestAnimationFrame(flush);
    };
    const source = new EventSource(`/api/jobs/${jobId}/events`);
    const onEvent = (event: MessageEvent): void => {
      mark(`/api/jobs/${jobId}`);
      mark("/api/jobs");
      const type = event.type;
      if (type.startsWith("batch.")) mark(`/api/jobs/${jobId}/batches`);
      if (type.startsWith("entry.")) mark(`/api/jobs/${jobId}/translations`);
      if (type.startsWith("validation.")) mark(`/api/jobs/${jobId}/issues`);
    };
    const eventTypes = [
      "job.started",
      "job.paused",
      "job.resumed",
      "job.completed",
      "job.failed",
      "batch.started",
      "batch.completed",
      "batch.partial",
      "batch.retrying",
      "batch.failed",
      "entry.translated",
      "entry.edited",
      "entry.locked",
      "entry.unlocked",
      "validation.created",
    ];
    for (const type of eventTypes) source.addEventListener(type, onEvent);
    return () => {
      source.close();
      if (frame.current !== undefined) window.cancelAnimationFrame(frame.current);
    };
  }, [jobId, mutate]);
}
