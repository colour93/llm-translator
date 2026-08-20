import { BookMarkedIcon, FileJsonIcon, PlusIcon, UserRoundIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiMutation } from "@/lib/api";
import type { ProjectDetail } from "@/lib/types";

type Modal = "resource" | "glossary" | "character" | undefined;

export function ProjectPage() {
  const { projectId } = useParams();
  const { data, error, isLoading, mutate } = useSWR<ProjectDetail>(
    projectId ? `/api/projects/${projectId}` : null,
  );
  const [modal, setModal] = useState<Modal>();
  if (isLoading) return <Skeleton className="h-[70vh]" />;
  if (error || !data)
    return <p className="text-sm text-destructive">{error?.message ?? "Project not found"}</p>;

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      if (modal === "resource") {
        await apiMutation(`/api/projects/${data.id}/resources`, "POST", {
          name: String(form.get("name")),
          fileName: String(form.get("fileName")),
          content: String(form.get("content")),
        });
      } else if (modal === "glossary") {
        await apiMutation(`/api/projects/${data.id}/glossary`, "POST", {
          source: String(form.get("source")),
          target: String(form.get("target")),
          description: String(form.get("description")),
        });
      } else if (modal === "character") {
        await apiMutation(`/api/projects/${data.id}/characters`, "POST", {
          key: String(form.get("key")),
          displayName: String(form.get("displayName")),
          speakingStyle: String(form.get("speakingStyle")),
          translationInstructions: String(form.get("translationInstructions")),
        });
      }
      await mutate();
      setModal(undefined);
      toast.success("Project data updated");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not save data");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={`${data.sourceLanguage} → ${data.targetLanguage}`}
        title={data.name}
        description="Resources and semantic context live here. Translation jobs snapshot these settings when they are created."
        actions={<Button render={<Link to="/jobs" />}>Open jobs</Button>}
      />
      <Tabs defaultValue="resources">
        <TabsList variant="line">
          <TabsTrigger value="resources">Resources</TabsTrigger>
          <TabsTrigger value="glossary">Glossary</TabsTrigger>
          <TabsTrigger value="characters">Characters</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="resources" className="flex flex-col gap-4 pt-4">
          <div className="flex justify-end">
            <Button onClick={() => setModal("resource")}>
              <PlusIcon data-icon="inline-start" />
              Import JSON
            </Button>
          </div>
          {data.resources.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {data.resources.map((resource) => (
                <Card key={resource.id}>
                  <CardHeader>
                    <CardTitle>{resource.name}</CardTitle>
                    <CardDescription>
                      {resource.fileName ?? "Standard JSON resource"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-4">
                    <Badge variant="secondary">{resource.type}</Badge>
                    <span className="font-mono text-sm">
                      {resource.entryCount.toLocaleString()} entries
                    </span>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <ProjectEmpty
              icon={FileJsonIcon}
              title="No resources"
              description="Import an array or an object with an entries array."
            />
          )}
        </TabsContent>
        <TabsContent value="glossary" className="flex flex-col gap-4 pt-4">
          <div className="flex justify-end">
            <Button onClick={() => setModal("glossary")}>
              <PlusIcon data-icon="inline-start" />
              Add term
            </Button>
          </div>
          {data.glossary.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {data.glossary.map((entry) => (
                <Card key={entry.id} size="sm">
                  <CardHeader>
                    <CardTitle>
                      {entry.source} → {entry.target}
                    </CardTitle>
                    <CardDescription>{entry.description || "No note"}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          ) : (
            <ProjectEmpty
              icon={BookMarkedIcon}
              title="Glossary is empty"
              description="Only matching terms are injected into each prompt."
            />
          )}
        </TabsContent>
        <TabsContent value="characters" className="flex flex-col gap-4 pt-4">
          <div className="flex justify-end">
            <Button onClick={() => setModal("character")}>
              <PlusIcon data-icon="inline-start" />
              Add character
            </Button>
          </div>
          {data.characters.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {data.characters.map((character) => (
                <Card key={character.id} size="sm">
                  <CardHeader>
                    <CardTitle>{character.displayName || character.key}</CardTitle>
                    <CardDescription>
                      {character.speakingStyle ||
                        character.translationInstructions ||
                        "No voice notes"}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          ) : (
            <ProjectEmpty
              icon={UserRoundIcon}
              title="No character profiles"
              description="Speaker keys can automatically inject voice direction."
            />
          )}
        </TabsContent>
        <TabsContent value="activity" className="pt-4">
          <div className="flex flex-col gap-3">
            {data.jobs.map((job) => (
              <Card key={job.id} size="sm">
                <CardContent className="flex items-center justify-between gap-4">
                  <div>
                    <Link className="font-medium hover:underline" to={`/jobs/${job.id}`}>
                      {job.id}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {Math.round(job.progress.progress * 100)}% · {job.progress.translated}/
                      {job.progress.total}
                    </p>
                  </div>
                  <StatusBadge status={job.status} />
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={modal !== undefined} onOpenChange={(open) => !open && setModal(undefined)}>
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>
                {modal === "resource"
                  ? "Import standard JSON"
                  : modal === "glossary"
                    ? "Add glossary term"
                    : "Add character profile"}
              </DialogTitle>
              <DialogDescription>
                This semantic context is versioned into future job snapshots.
              </DialogDescription>
            </DialogHeader>
            {modal === "resource" ? (
              <ResourceFields />
            ) : modal === "glossary" ? (
              <GlossaryFields />
            ) : (
              <CharacterFields />
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModal(undefined)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ProjectEmpty({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof FileJsonIcon;
  title: string;
  description: string;
}) {
  return (
    <Empty className="border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function ResourceFields() {
  return (
    <FieldGroup>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="resource-name">Name</FieldLabel>
          <Input id="resource-name" name="name" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="resource-file">File name</FieldLabel>
          <Input id="resource-file" name="fileName" placeholder="dialogue.json" required />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="resource-content">JSON content</FieldLabel>
        <Textarea
          id="resource-content"
          name="content"
          className="min-h-64 font-mono"
          placeholder={'{"entries":[{"id":"intro-1","source":"Welcome, {player}!"}]}'}
          required
        />
      </Field>
    </FieldGroup>
  );
}

function GlossaryFields() {
  return (
    <FieldGroup>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="term-source">Source term</FieldLabel>
          <Input id="term-source" name="source" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="term-target">Required target</FieldLabel>
          <Input id="term-target" name="target" required />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="term-description">Usage note</FieldLabel>
        <Textarea id="term-description" name="description" />
      </Field>
    </FieldGroup>
  );
}

function CharacterFields() {
  return (
    <FieldGroup>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="character-key">Speaker key</FieldLabel>
          <Input id="character-key" name="key" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="character-name">Display name</FieldLabel>
          <Input id="character-name" name="displayName" />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="character-style">Speaking style</FieldLabel>
        <Input id="character-style" name="speakingStyle" />
      </Field>
      <Field>
        <FieldLabel htmlFor="character-instructions">Translation instructions</FieldLabel>
        <Textarea id="character-instructions" name="translationInstructions" />
      </Field>
    </FieldGroup>
  );
}
