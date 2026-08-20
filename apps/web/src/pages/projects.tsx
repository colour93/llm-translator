import { ArrowRightIcon, FolderPlusIcon, LanguagesIcon, PlusIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import useSWR from "swr";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMutation } from "@/lib/api";
import type { ProjectSummary } from "@/lib/types";

export function ProjectsPage() {
  const { data, error, isLoading, mutate } = useSWR<ProjectSummary[]>("/api/projects");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const createProject = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await apiMutation("/api/projects", "POST", {
        name: String(form.get("name")),
        sourceLanguage: String(form.get("sourceLanguage")),
        targetLanguage: String(form.get("targetLanguage")),
      });
      await mutate();
      setOpen(false);
      toast.success("Project created");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not create project");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Localization workspace"
        title="Projects"
        description="Organize resources, terminology, characters, and resumable translation runs around a stable language pair."
        actions={
          <Button onClick={() => setOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            New project
          </Button>
        }
      />
      {error ? <p className="text-sm text-destructive">{error.message}</p> : null}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-56" />
          ))}
        </div>
      ) : data?.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((project, index) => (
            <Card key={project.id} className="reveal" style={{ animationDelay: `${index * 55}ms` }}>
              <CardHeader>
                <CardTitle className="font-display text-2xl">{project.name}</CardTitle>
                <CardDescription>
                  {project.sourceLanguage} → {project.targetLanguage}
                </CardDescription>
                <CardAction>
                  <LanguagesIcon className="size-5 text-muted-foreground" aria-hidden />
                </CardAction>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-3 font-mono text-xs">
                  <div className="flex flex-col gap-1">
                    <dt className="text-muted-foreground uppercase">Resources</dt>
                    <dd className="text-xl font-semibold">{project.resourceCount}</dd>
                  </div>
                  <div className="flex flex-col gap-1">
                    <dt className="text-muted-foreground uppercase">Jobs</dt>
                    <dd className="text-xl font-semibold">{project.jobCount}</dd>
                  </div>
                </dl>
              </CardContent>
              <CardFooter>
                <Button
                  variant="outline"
                  className="w-full"
                  render={<Link to={`/projects/${project.id}`} />}
                >
                  Open workspace
                  <ArrowRightIcon data-icon="inline-end" />
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : (
        <Empty className="min-h-96 border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FolderPlusIcon />
            </EmptyMedia>
            <EmptyTitle>No projects yet</EmptyTitle>
            <EmptyDescription>
              Create a language workspace, then import your standard JSON resource.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setOpen(true)}>Create first project</Button>
          </EmptyContent>
        </Empty>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={createProject} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Create project</DialogTitle>
              <DialogDescription>
                The language pair becomes the compatibility boundary for profiles.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="project-name">Project name</FieldLabel>
                <Input id="project-name" name="name" placeholder="Moon Harbor" required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="source-language">Source language</FieldLabel>
                  <Input
                    id="source-language"
                    name="sourceLanguage"
                    placeholder="English"
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="target-language">Target language</FieldLabel>
                  <Input
                    id="target-language"
                    name="targetLanguage"
                    placeholder="Simplified Chinese"
                    required
                  />
                </Field>
              </div>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating…" : "Create project"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
