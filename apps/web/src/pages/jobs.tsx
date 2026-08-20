import { ArrowRightIcon, GaugeIcon, PlusIcon } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import useSWR from "swr";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiMutation } from "@/lib/api";
import type { JobListItem, ProjectDetail, ProjectSummary, TranslationProfile } from "@/lib/types";

export function JobsPage() {
  const { data: jobs = [], mutate } = useSWR<JobListItem[]>("/api/jobs", { refreshInterval: 5000 });
  const { data: projects = [] } = useSWR<ProjectSummary[]>("/api/projects");
  const { data: profiles = [] } = useSWR<TranslationProfile[]>("/api/profiles");
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [resourceId, setResourceId] = useState<string | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const { data: project } = useSWR<ProjectDetail>(projectId ? `/api/projects/${projectId}` : null);
  const compatibleProfiles = useMemo(
    () =>
      profiles.filter(
        (profile) =>
          !project ||
          (profile.sourceLanguage === project.sourceLanguage &&
            profile.targetLanguage === project.targetLanguage),
      ),
    [profiles, project],
  );

  const create = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!projectId || !resourceId || !profileId) {
      toast.error("Select project, resource, and profile");
      return;
    }
    try {
      const job = await apiMutation<JobListItem>("/api/jobs", "POST", {
        projectId,
        resourceId,
        profileId,
      });
      await mutate();
      setOpen(false);
      toast.success("Job checkpoint created", {
        action: { label: "Open", onClick: () => window.location.assign(`/jobs/${job.id}`) },
      });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not create job");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Execution ledger"
        title="Translation jobs"
        description="Every run is persisted as batches, attempts, issues, and events. Closing this page never interrupts the service."
        actions={
          <Button onClick={() => setOpen(true)} disabled={!projects.length || !profiles.length}>
            <PlusIcon data-icon="inline-start" />
            Create job
          </Button>
        }
      />
      {jobs.length ? (
        <Card>
          <CardHeader>
            <CardTitle>All jobs</CardTitle>
            <CardDescription>
              REST snapshots refresh periodically; live pages add SSE deltas.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead className="text-right">Open</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <p className="font-mono text-xs font-medium">{job.id}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(job.createdAt).toLocaleString()}
                      </p>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={job.status} />
                    </TableCell>
                    <TableCell className="min-w-56">
                      <Progress value={job.progress.progress * 100}>
                        <ProgressLabel>
                          {job.progress.translated.toLocaleString()} /{" "}
                          {job.progress.total.toLocaleString()}
                        </ProgressLabel>
                        <ProgressValue>
                          {() => `${Math.round(job.progress.progress * 100)}%`}
                        </ProgressValue>
                      </Progress>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {job.snapshot.profile.model}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Open job"
                        render={<Link to={`/jobs/${job.id}`} />}
                      >
                        <ArrowRightIcon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <Empty className="min-h-96 border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GaugeIcon />
            </EmptyMedia>
            <EmptyTitle>No jobs yet</EmptyTitle>
            <EmptyDescription>
              Create a job after importing a resource and configuring a compatible profile.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Create translation job</DialogTitle>
              <DialogDescription>
                A frozen semantic snapshot is created now; starting execution is a separate action.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <Selection
                label="Project"
                items={projects.map((item) => ({ label: item.name, value: item.id }))}
                value={projectId}
                onChange={(value) => {
                  setProjectId(value);
                  setResourceId(null);
                  setProfileId(null);
                }}
              />
              <Selection
                label="Resource"
                items={(project?.resources ?? []).map((item) => ({
                  label: `${item.name} · ${item.entryCount} entries`,
                  value: item.id,
                }))}
                value={resourceId}
                onChange={setResourceId}
                disabled={!project}
              />
              <Selection
                label="Profile"
                items={compatibleProfiles.map((item) => ({
                  label: `${item.name} · ${item.model}`,
                  value: item.id,
                }))}
                value={profileId}
                onChange={setProfileId}
                disabled={!project}
              />
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create checkpoint</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Selection({
  label,
  items,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  items: Array<{ label: string; value: string }>;
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}) {
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel>{label}</FieldLabel>
      <Select items={items} value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={`Select ${label.toLowerCase()}`} />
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
  );
}
