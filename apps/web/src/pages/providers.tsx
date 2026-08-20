import { CircleCheckIcon, CloudCogIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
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
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiMutation } from "@/lib/api";
import type { SafeProviderProfile } from "@/lib/types";

export function ProvidersPage() {
  const { data = [], mutate } = useSWR<SafeProviderProfile[]>("/api/providers");
  const [open, setOpen] = useState(false);
  const [testing, setTesting] = useState<string>();

  const create = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const headerText = String(form.get("headers") ?? "").trim();
      await apiMutation("/api/providers", "POST", {
        name: String(form.get("name")),
        baseUrl: String(form.get("baseUrl")),
        apiKey: String(form.get("apiKey")),
        defaultModel: String(form.get("defaultModel")),
        timeoutMs: Number(form.get("timeoutMs")),
        headers: headerText ? JSON.parse(headerText) : undefined,
      });
      await mutate();
      setOpen(false);
      toast.success("Provider saved");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not save provider");
    }
  };

  const test = async (provider: SafeProviderProfile): Promise<void> => {
    setTesting(provider.id);
    try {
      const response = await apiMutation<{ ok: boolean; models: string[] }>(
        `/api/providers/${provider.id}/test`,
        "POST",
      );
      toast.success(
        `Connected${response.models.length ? ` · ${response.models.length} models` : ""}`,
      );
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Connection failed");
    } finally {
      setTesting(undefined);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Global configuration"
        title="Providers"
        description="Connect any OpenAI-compatible endpoint. Secrets are masked in every client response and excluded from logs."
        actions={
          <Button onClick={() => setOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            Add provider
          </Button>
        }
      />
      {data.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map((provider) => (
            <Card key={provider.id}>
              <CardHeader>
                <CardTitle>{provider.name}</CardTitle>
                <CardDescription className="truncate font-mono">{provider.baseUrl}</CardDescription>
                <CardAction>
                  <Badge variant="outline">OpenAI compatible</Badge>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <dl className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground uppercase">Credential</dt>
                    <dd className="mt-1 font-mono">{provider.apiKey.masked}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground uppercase">Default model</dt>
                    <dd className="mt-1 font-mono">{provider.defaultModel || "Not set"}</dd>
                  </div>
                </dl>
                <Button
                  variant="outline"
                  onClick={() => void test(provider)}
                  disabled={testing === provider.id}
                >
                  {testing === provider.id ? (
                    <RefreshCwIcon className="animate-spin" data-icon="inline-start" />
                  ) : (
                    <CircleCheckIcon data-icon="inline-start" />
                  )}
                  {testing === provider.id ? "Testing…" : "Test connection"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Empty className="min-h-96 border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CloudCogIcon />
            </EmptyMedia>
            <EmptyTitle>No providers configured</EmptyTitle>
            <EmptyDescription>
              Add an endpoint before building a translation profile.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Add provider</DialogTitle>
              <DialogDescription>
                Credentials are stored only by the local service and never returned in full.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="provider-name">Display name</FieldLabel>
                <Input id="provider-name" name="name" placeholder="Local gateway" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="provider-url">Base URL</FieldLabel>
                <Input
                  id="provider-url"
                  name="baseUrl"
                  type="url"
                  placeholder="https://api.openai.com/v1"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="provider-key">API key</FieldLabel>
                <Input
                  id="provider-key"
                  name="apiKey"
                  type="password"
                  autoComplete="off"
                  required
                />
                <FieldDescription>
                  Use the environment-secret API for deployments that cannot persist credentials.
                </FieldDescription>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="provider-model">Default model</FieldLabel>
                  <Input id="provider-model" name="defaultModel" placeholder="gpt-4.1-mini" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="provider-timeout">Timeout (ms)</FieldLabel>
                  <Input
                    id="provider-timeout"
                    name="timeoutMs"
                    type="number"
                    defaultValue="60000"
                    min="1000"
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="provider-headers">Custom headers (JSON)</FieldLabel>
                <Input id="provider-headers" name="headers" placeholder='{"x-tenant":"studio"}' />
                <FieldDescription>
                  Authorization is managed separately and cannot leak through the UI.
                </FieldDescription>
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save provider</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
