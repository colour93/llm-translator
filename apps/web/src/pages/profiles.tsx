import { Layers3Icon, PlusIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiMutation } from "@/lib/api";
import type { SafeProviderProfile, TranslationProfile } from "@/lib/types";

export function ProfilesPage() {
  const { data = [], mutate } = useSWR<TranslationProfile[]>("/api/profiles");
  const { data: providers = [] } = useSWR<SafeProviderProfile[]>("/api/providers");
  const [open, setOpen] = useState(false);
  const [providerId, setProviderId] = useState<string | null>(null);
  const [respectBoundary, setRespectBoundary] = useState(true);
  const [includeGlossary, setIncludeGlossary] = useState(true);
  const [includeCharacters, setIncludeCharacters] = useState(true);

  const create = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!providerId) {
      toast.error("Select a provider");
      return;
    }
    const number = (name: string): number => Number(form.get(name));
    try {
      await apiMutation("/api/profiles", "POST", {
        name: String(form.get("name")),
        providerProfileId: providerId,
        model: String(form.get("model")),
        sourceLanguage: String(form.get("sourceLanguage")),
        targetLanguage: String(form.get("targetLanguage")),
        systemPrompt: String(form.get("systemPrompt")),
        projectPrompt: String(form.get("projectPrompt")),
        temperature: number("temperature"),
        batch: {
          minEntries: number("minEntries"),
          maxEntries: number("maxEntries"),
          targetSourceTokens: number("targetSourceTokens"),
          maxPromptTokens: number("maxPromptTokens"),
          respectSemanticBoundary: respectBoundary,
        },
        context: {
          mode: "source",
          beforeEntries: number("beforeEntries"),
          afterEntries: number("afterEntries"),
          maxBeforeTokens: number("maxBeforeTokens"),
          maxAfterTokens: number("maxAfterTokens"),
          includeCharacters,
          includeGlossary,
          includeTranslationMemory: false,
        },
        retry: {
          maxAttempts: number("maxAttempts"),
          baseDelayMs: number("baseDelayMs"),
          maxDelayMs: number("maxDelayMs"),
        },
        limits: {
          concurrency: number("concurrency"),
          requestsPerMinute: number("requestsPerMinute"),
        },
      });
      await mutate();
      setOpen(false);
      toast.success("Translation profile created");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not create profile");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Reusable semantics"
        title="Translation profiles"
        description="Profiles separate semantic choices from execution limits. Every job takes an immutable snapshot at creation."
        actions={
          <Button onClick={() => setOpen(true)} disabled={!providers.length}>
            <PlusIcon data-icon="inline-start" />
            New profile
          </Button>
        }
      />
      {data.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map((profile) => (
            <Card key={profile.id}>
              <CardHeader>
                <CardTitle>{profile.name}</CardTitle>
                <CardDescription>
                  {profile.sourceLanguage} → {profile.targetLanguage}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-2">
                  <Badge>{profile.model}</Badge>
                  <Badge variant="secondary">{profile.limits.concurrency} concurrent</Badge>
                  <Badge variant="outline">{profile.batch.targetSourceTokens} source tokens</Badge>
                </div>
                <p className="line-clamp-2 text-sm text-muted-foreground">{profile.systemPrompt}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Empty className="min-h-96 border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Layers3Icon />
            </EmptyMedia>
            <EmptyTitle>No profiles</EmptyTitle>
            <EmptyDescription>
              {providers.length
                ? "Create a reusable prompt, batching, and execution policy."
                : "Configure a provider first."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Create translation profile</DialogTitle>
              <DialogDescription>
                Group semantic context separately from throughput and retry settings.
              </DialogDescription>
            </DialogHeader>
            <Tabs defaultValue="identity">
              <TabsList>
                <TabsTrigger value="identity">Identity</TabsTrigger>
                <TabsTrigger value="batch">Batching</TabsTrigger>
                <TabsTrigger value="context">Context</TabsTrigger>
                <TabsTrigger value="execution">Execution</TabsTrigger>
              </TabsList>
              <TabsContent value="identity" className="pt-4">
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="profile-name">Name</FieldLabel>
                    <Input id="profile-name" name="name" required />
                  </Field>
                  <Field>
                    <FieldLabel>Provider</FieldLabel>
                    <Select
                      items={providers.map((provider) => ({
                        label: provider.name,
                        value: provider.id,
                      }))}
                      value={providerId}
                      onValueChange={setProviderId}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select provider" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {providers.map((provider) => (
                            <SelectItem key={provider.id} value={provider.id}>
                              {provider.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <div className="grid grid-cols-3 gap-3">
                    <NumberField id="temperature" label="Temperature" value="0.2" step="0.1" />
                    <TextField id="sourceLanguage" label="Source" value="English" />
                    <TextField id="targetLanguage" label="Target" value="Simplified Chinese" />
                  </div>
                  <TextField
                    id="model"
                    label="Model"
                    value={
                      providers.find((provider) => provider.id === providerId)?.defaultModel ?? ""
                    }
                  />
                  <Field>
                    <FieldLabel htmlFor="systemPrompt">System prompt</FieldLabel>
                    <Textarea
                      id="systemPrompt"
                      name="systemPrompt"
                      defaultValue="Produce natural, faithful game localization that preserves voice and formatting."
                      required
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="projectPrompt">Project instructions</FieldLabel>
                    <Textarea id="projectPrompt" name="projectPrompt" />
                  </Field>
                </FieldGroup>
              </TabsContent>
              <TabsContent value="batch" className="pt-4">
                <FieldGroup>
                  <div className="grid grid-cols-2 gap-3">
                    <NumberField id="minEntries" label="Minimum entries" value="3" />
                    <NumberField id="maxEntries" label="Maximum entries" value="20" />
                    <NumberField
                      id="targetSourceTokens"
                      label="Target source tokens"
                      value="1200"
                    />
                    <NumberField id="maxPromptTokens" label="Maximum prompt tokens" value="8192" />
                  </div>
                  <Field orientation="horizontal">
                    <FieldLabel htmlFor="respectBoundary">Respect scene boundaries</FieldLabel>
                    <Switch
                      id="respectBoundary"
                      checked={respectBoundary}
                      onCheckedChange={setRespectBoundary}
                    />
                  </Field>
                </FieldGroup>
              </TabsContent>
              <TabsContent value="context" className="pt-4">
                <FieldGroup>
                  <div className="grid grid-cols-2 gap-3">
                    <NumberField id="beforeEntries" label="Entries before" value="5" />
                    <NumberField id="afterEntries" label="Entries after" value="5" />
                    <NumberField id="maxBeforeTokens" label="Before token cap" value="600" />
                    <NumberField id="maxAfterTokens" label="After token cap" value="600" />
                  </div>
                  <Field orientation="horizontal">
                    <FieldLabel htmlFor="includeGlossary">Inject matching glossary</FieldLabel>
                    <Switch
                      id="includeGlossary"
                      checked={includeGlossary}
                      onCheckedChange={setIncludeGlossary}
                    />
                  </Field>
                  <Field orientation="horizontal">
                    <FieldLabel htmlFor="includeCharacters">Inject active characters</FieldLabel>
                    <Switch
                      id="includeCharacters"
                      checked={includeCharacters}
                      onCheckedChange={setIncludeCharacters}
                    />
                  </Field>
                </FieldGroup>
              </TabsContent>
              <TabsContent value="execution" className="pt-4">
                <FieldGroup>
                  <div className="grid grid-cols-2 gap-3">
                    <NumberField id="concurrency" label="Concurrency" value="3" />
                    <NumberField id="requestsPerMinute" label="Requests / minute" value="60" />
                    <NumberField id="maxAttempts" label="Maximum attempts" value="3" />
                    <NumberField id="baseDelayMs" label="Base retry delay (ms)" value="1000" />
                    <NumberField id="maxDelayMs" label="Max retry delay (ms)" value="30000" />
                  </div>
                  <FieldDescription>
                    Pause uses graceful-finish: active requests may complete, but no new batch is
                    dispatched.
                  </FieldDescription>
                </FieldGroup>
              </TabsContent>
            </Tabs>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create profile</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TextField({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} name={id} defaultValue={value} required />
    </Field>
  );
}

function NumberField({
  id,
  label,
  value,
  step = "1",
}: {
  id: string;
  label: string;
  value: string;
  step?: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} name={id} type="number" min="0" step={step} defaultValue={value} required />
    </Field>
  );
}
