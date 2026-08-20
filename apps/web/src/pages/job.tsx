import type { TranslationEntry } from "@loc/core";
import {
  CirclePauseIcon,
  DownloadIcon,
  EyeIcon,
  LockIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  ShieldCheckIcon,
  UnlockIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import useSWR from "swr";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useJobStream } from "@/hooks/use-job-stream";
import { apiMutation } from "@/lib/api";
import type {
  JobDetail,
  TranslationAttempt,
  TranslationBatch,
  TranslationRecord,
  ValidationIssue,
} from "@/lib/types";

interface PromptPreviewData {
  system: string;
  user: string;
  estimatedTokens: number;
  sections: Record<string, string>;
}

export function JobPage() {
  const { jobId } = useParams();
  useJobStream(jobId);
  const {
    data: job,
    error,
    mutate: mutateJob,
  } = useSWR<JobDetail>(jobId ? `/api/jobs/${jobId}` : null);
  const { data: batches = [] } = useSWR<TranslationBatch[]>(
    jobId ? `/api/jobs/${jobId}/batches` : null,
  );
  const { data: translations = [], mutate: mutateTranslations } = useSWR<TranslationRecord[]>(
    jobId ? `/api/jobs/${jobId}/translations` : null,
  );
  const { data: issues = [] } = useSWR<ValidationIssue[]>(
    jobId ? `/api/jobs/${jobId}/issues` : null,
  );
  const { data: attempts = [] } = useSWR<TranslationAttempt[]>(
    jobId ? `/api/jobs/${jobId}/attempts` : null,
  );
  const { data: entries = [] } = useSWR<TranslationEntry[]>(
    job ? `/api/resources/${job.resourceId}/entries` : null,
  );
  const [selectedTranslation, setSelectedTranslation] = useState<TranslationRecord>();
  const [busy, setBusy] = useState(false);
  const entryById = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
  const tokenUsage = attempts.reduce(
    (total, attempt) => total + (attempt.inputTokens ?? 0) + (attempt.outputTokens ?? 0),
    0,
  );
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!job) return <Skeleton className="h-[70vh]" />;

  const control = async (
    action: "start" | "pause" | "resume" | "cancel" | "retry",
  ): Promise<void> => {
    setBusy(true);
    try {
      await apiMutation(`/api/jobs/${job.id}/${action}`, "POST");
      await mutateJob();
      toast.success(`Job ${action} requested`);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Control request failed");
    } finally {
      setBusy(false);
    }
  };
  const validate = async (): Promise<void> => {
    try {
      const result = await apiMutation<{ valid: boolean; issues: unknown[] }>(
        `/api/jobs/${job.id}/validate`,
        "POST",
      );
      toast[result.valid ? "success" : "warning"](
        result.valid ? "Validation passed" : `${result.issues.length} issues found`,
      );
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Validation failed");
    }
  };
  const download = async (): Promise<void> => {
    const response = await fetch(`/api/jobs/${job.id}/export`, { method: "POST" });
    if (!response.ok) {
      toast.error("Export failed");
      return;
    }
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download =
      response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ??
      "translations.json";
    anchor.click();
    URL.revokeObjectURL(href);
  };

  const actions = (
    <>
      {job.status === "CREATED" ? (
        <Button onClick={() => void control("start")} disabled={busy}>
          <PlayIcon data-icon="inline-start" />
          Start
        </Button>
      ) : null}
      {job.status === "RUNNING" ? (
        <Button variant="outline" onClick={() => void control("pause")} disabled={busy}>
          <CirclePauseIcon data-icon="inline-start" />
          Pause
        </Button>
      ) : null}
      {job.status === "PAUSED" ? (
        <Button onClick={() => void control("resume")} disabled={busy}>
          <PlayIcon data-icon="inline-start" />
          Resume
        </Button>
      ) : null}
      {job.status === "FAILED" ? (
        <Button onClick={() => void control("retry")} disabled={busy}>
          <RotateCcwIcon data-icon="inline-start" />
          Retry failures
        </Button>
      ) : null}
      {job.status === "COMPLETED" ? (
        <Button onClick={() => void download()}>
          <DownloadIcon data-icon="inline-start" />
          Export
        </Button>
      ) : null}
    </>
  );
  const selectedEntry = selectedTranslation
    ? entryById.get(selectedTranslation.entryId)
    : undefined;

  return (
    <>
      <PageHeader
        eyebrow={job.id}
        title="Live job"
        description={`${job.snapshot.profile.name} · ${job.snapshot.profile.model} · snapshot ${job.snapshot.semanticFingerprint.slice(0, 10)}`}
        actions={actions}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Metric label="Status">
          <StatusBadge status={job.status} />
        </Metric>
        <Metric
          label="Translated"
          value={`${job.progress.translated.toLocaleString()} / ${job.progress.total.toLocaleString()}`}
        />
        <Metric
          label="Running batches"
          value={String(job.progress.runningBatches)}
          hint={`${job.progress.pendingBatches} pending`}
        />
        <Metric
          label="Token usage"
          value={tokenUsage.toLocaleString()}
          hint={`${attempts.length} attempts`}
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Overall progress</CardTitle>
          <CardDescription>
            SSE events are aggregated once per animation frame before cache revalidation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Progress value={job.progress.progress * 100}>
            <ProgressLabel>
              {job.progress.failed
                ? `${job.progress.failed} need attention`
                : "Translation coverage"}
            </ProgressLabel>
            <ProgressValue>{() => `${Math.round(job.progress.progress * 100)}%`}</ProgressValue>
          </Progress>
        </CardContent>
      </Card>

      <Tabs defaultValue="translations">
        <TabsList variant="line">
          <TabsTrigger value="translations">Translations</TabsTrigger>
          <TabsTrigger value="batches">Batches</TabsTrigger>
          <TabsTrigger value="issues">
            Issues ({issues.filter((issue) => !issue.resolvedAt).length})
          </TabsTrigger>
          <TabsTrigger value="prompt">Prompt preview</TabsTrigger>
        </TabsList>
        <TabsContent value="translations" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Recent output</CardTitle>
              <CardDescription>
                Human edits and locks are stored in the same checkpoint as generated results.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Source</TableHead>
                    <TableHead>Translation</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Edit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {translations
                    .slice(-100)
                    .reverse()
                    .map((translation) => {
                      const entry = entryById.get(translation.entryId);
                      return (
                        <TableRow key={translation.id}>
                          <TableCell className="max-w-sm">
                            <p className="line-clamp-2">{entry?.source ?? translation.entryId}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {entry?.speaker || "—"}
                            </p>
                          </TableCell>
                          <TableCell className="max-w-sm">
                            <p className="line-clamp-2">{translation.text}</p>
                          </TableCell>
                          <TableCell>
                            {translation.locked ? (
                              <Badge>
                                <LockIcon />
                                Locked
                              </Badge>
                            ) : (
                              <Badge variant="secondary">{translation.status}</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Edit translation"
                              onClick={() => setSelectedTranslation(translation)}
                            >
                              <EyeIcon />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
              {translations.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>Waiting for output</EmptyTitle>
                    <EmptyDescription>
                      Start the job to see translations appear here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="batches" className="pt-4">
          <BatchTable batches={batches} />
        </TabsContent>
        <TabsContent value="issues" className="pt-4">
          <IssuesPanel issues={issues} onValidate={validate} />
        </TabsContent>
        <TabsContent value="prompt" className="pt-4">
          <PromptPanel jobId={job.id} batches={batches} />
        </TabsContent>
      </Tabs>

      {selectedTranslation ? (
        <TranslationEditor
          key={selectedTranslation.id}
          translation={selectedTranslation}
          {...(selectedEntry ? { entry: selectedEntry } : {})}
          attempts={attempts.filter((attempt) => attempt.entryId === selectedTranslation.entryId)}
          issues={issues.filter((issue) => issue.entryId === selectedTranslation.entryId)}
          onClose={() => setSelectedTranslation(undefined)}
          onSaved={async () => {
            await mutateTranslations();
            await mutateJob();
          }}
        />
      ) : null}
    </>
  );
}

function Metric({
  label,
  value,
  hint,
  children,
}: {
  label: string;
  value?: string;
  hint?: string;
  children?: React.ReactNode;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription className="font-mono text-[11px] tracking-wider uppercase">
          {label}
        </CardDescription>
        <CardTitle className="font-display text-3xl tabular-nums">{children ?? value}</CardTitle>
      </CardHeader>
      {hint ? <CardContent className="text-xs text-muted-foreground">{hint}</CardContent> : null}
    </Card>
  );
}

function BatchTable({ batches }: { batches: TranslationBatch[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Batch scheduler</CardTitle>
        <CardDescription>
          Partial batches preserve successful entries and spawn a targeted child batch.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Batch</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Entries</TableHead>
              <TableHead>Attempt</TableHead>
              <TableHead>Context</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.map((batch) => (
              <TableRow key={batch.id}>
                <TableCell className="font-mono text-xs">{batch.id.slice(-10)}</TableCell>
                <TableCell>
                  <StatusBadge status={batch.status} />
                </TableCell>
                <TableCell>{batch.entries.length}</TableCell>
                <TableCell>{batch.attemptCount}</TableCell>
                <TableCell className="text-muted-foreground">
                  {batch.before.length} before / {batch.after.length} after
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function IssuesPanel({
  issues,
  onValidate,
}: {
  issues: ValidationIssue[];
  onValidate: () => Promise<void>;
}) {
  const unresolved = issues.filter((issue) => !issue.resolvedAt);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Validation issues</CardTitle>
        <CardDescription>
          Placeholder, tag, structured-output, and provider failures are preserved for targeted
          retry.
        </CardDescription>
        <div className="mt-2">
          <Button variant="outline" onClick={() => void onValidate()}>
            <ShieldCheckIcon data-icon="inline-start" />
            Validate now
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {unresolved.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Severity</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Message</TableHead>
                <TableHead>Entry</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {unresolved.map((issue) => (
                <TableRow key={issue.id}>
                  <TableCell>
                    <Badge variant={issue.severity === "error" ? "destructive" : "secondary"}>
                      {issue.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{issue.code}</TableCell>
                  <TableCell>{issue.message}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {issue.entryId?.slice(-10) ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No unresolved issues</EmptyTitle>
              <EmptyDescription>
                Run validation after translation completes for a final integrity pass.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}

function PromptPanel({ jobId, batches }: { jobId: string; batches: TranslationBatch[] }) {
  const [batchId, setBatchId] = useState<string | null>(batches[0]?.id ?? null);
  const { data } = useSWR<PromptPreviewData>(
    batchId ? `/api/jobs/${jobId}/batches/${batchId}/prompt-preview` : null,
  );
  const items = batches.map((batch) => ({
    label: `${batch.id.slice(-10)} · ${batch.entries.length} entries`,
    value: batch.id,
  }));
  return (
    <div className="flex flex-col gap-4">
      <Field className="max-w-md">
        <FieldLabel>Batch</FieldLabel>
        <Select items={items} value={batchId} onValueChange={setBatchId}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Select batch" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {data ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Final prompt · {data.estimatedTokens.toLocaleString()} estimated tokens
            </CardTitle>
            <CardDescription>
              Preview is assembled through the same pipeline as provider requests and does not call
              the model.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="system">
              <TabsList>
                <TabsTrigger value="system">System</TabsTrigger>
                <TabsTrigger value="glossary">Glossary</TabsTrigger>
                <TabsTrigger value="context">Context</TabsTrigger>
                <TabsTrigger value="batch">Batch</TabsTrigger>
              </TabsList>
              <TabsContent value="system" className="pt-3">
                <PromptCode>{data.system}</PromptCode>
              </TabsContent>
              <TabsContent value="glossary" className="pt-3">
                <PromptCode>{data.sections.glossary ?? ""}</PromptCode>
              </TabsContent>
              <TabsContent value="context" className="grid gap-3 pt-3 lg:grid-cols-2">
                <PromptCode>{data.sections.before ?? ""}</PromptCode>
                <PromptCode>{data.sections.after ?? ""}</PromptCode>
              </TabsContent>
              <TabsContent value="batch" className="pt-3">
                <PromptCode>{data.sections.batch ?? ""}</PromptCode>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      ) : (
        <Skeleton className="h-80" />
      )}
    </div>
  );
}

function PromptCode({ children }: { children: string }) {
  return (
    <pre className="max-h-[34rem] overflow-auto rounded-md bg-muted p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
      {children}
    </pre>
  );
}

function TranslationEditor({
  translation,
  entry,
  attempts,
  issues,
  onClose,
  onSaved,
}: {
  translation: TranslationRecord;
  entry?: TranslationEntry;
  attempts: TranslationAttempt[];
  issues: ValidationIssue[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [text, setText] = useState(translation.text);
  const [locked, setLocked] = useState(translation.locked);
  const mutate = async (path: string, body?: unknown): Promise<void> => {
    try {
      await apiMutation(path, body === undefined ? "POST" : "PATCH", body);
      await onSaved();
      toast.success("Translation updated");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Update failed");
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit translation</DialogTitle>
          <DialogDescription>
            {entry?.speaker ? `${entry.speaker} · ` : ""}
            {entry?.scene ?? "No scene metadata"}
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="edit">
          <TabsList>
            <TabsTrigger value="edit">Editor</TabsTrigger>
            <TabsTrigger value="attempts">Attempts ({attempts.length})</TabsTrigger>
            <TabsTrigger value="issues">Issues ({issues.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="edit" className="pt-4">
            <FieldGroup>
              <Field>
                <FieldLabel>Source</FieldLabel>
                <pre className="rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                  {entry?.source ?? translation.entryId}
                </pre>
              </Field>
              <Field>
                <FieldLabel htmlFor="translation-text">Target</FieldLabel>
                <Textarea
                  id="translation-text"
                  className="min-h-40"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
              </Field>
            </FieldGroup>
          </TabsContent>
          <TabsContent value="attempts" className="pt-4">
            <div className="flex max-h-80 flex-col gap-3 overflow-auto">
              {attempts.map((attempt) => (
                <Card key={attempt.id} size="sm">
                  <CardHeader>
                    <CardTitle>Attempt {attempt.attemptNumber}</CardTitle>
                    <CardDescription>
                      {attempt.model} · {attempt.latencyMs ?? "—"} ms
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="text-xs">
                    {attempt.error ? (
                      <p className="text-destructive">
                        {attempt.error.code}: {attempt.error.message}
                      </p>
                    ) : (
                      <p>{attempt.output}</p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="issues" className="pt-4">
            <div className="flex flex-col gap-2">
              {issues.map((issue) => (
                <div key={issue.id} className="flex items-start gap-2">
                  <Badge variant={issue.severity === "error" ? "destructive" : "secondary"}>
                    {issue.code}
                  </Badge>
                  <p className="text-sm">{issue.message}</p>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
        <DialogFooter>
          <Button variant="ghost" size="icon" aria-label="Close editor" onClick={onClose}>
            <XIcon />
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const next = !locked;
              setLocked(next);
              void mutate(`/api/translations/${translation.id}/${next ? "lock" : "unlock"}`);
            }}
          >
            {locked ? (
              <UnlockIcon data-icon="inline-start" />
            ) : (
              <LockIcon data-icon="inline-start" />
            )}
            {locked ? "Unlock" : "Lock"}
          </Button>
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => void mutate(`/api/translations/${translation.id}/retranslate`)}
          >
            <RefreshCwIcon data-icon="inline-start" />
            Retranslate
          </Button>
          <Button onClick={() => void mutate(`/api/translations/${translation.id}`, { text })}>
            <SaveIcon data-icon="inline-start" />
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
