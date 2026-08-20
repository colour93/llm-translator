import { afterEach, describe, expect, test } from "bun:test";
import type { ProviderRequest, TranslationProvider } from "@loc/core";
import { LocalizationDatabase } from "@loc/database";
import { LocalizationEngine } from "@loc/engine";
import { createApplication } from "./app";

let database: LocalizationDatabase | undefined;
afterEach(() => database?.close());

describe("HTTP application and SSE", () => {
  test("runs a complete job through HTTP and replays persisted events", async () => {
    database = new LocalizationDatabase(":memory:");
    const provider: TranslationProvider = {
      async translate(request: ProviderRequest) {
        return {
          content: JSON.stringify({
            translations: request.entryIds.map((id) => ({ id, text: `目标:${id} {name}` })),
          }),
        };
      },
    };
    const engine = new LocalizationEngine(database, { providerFactory: () => provider });
    const application = createApplication({ database, engine });
    const send = async (path: string, method = "GET", body?: unknown, headers?: HeadersInit) =>
      application.fetch(
        new Request(`http://localhost${path}`, {
          method,
          headers: {
            ...(body === undefined ? {} : { "content-type": "application/json" }),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );

    const project = await json<{ id: string }>(
      await send("/api/projects", "POST", {
        name: "HTTP project",
        sourceLanguage: "English",
        targetLanguage: "Chinese",
      }),
    );
    const providerProfile = await json<{ id: string; apiKey: { masked: string } }>(
      await send("/api/providers", "POST", {
        name: "Mock",
        baseUrl: "http://127.0.0.1:1/v1",
        apiKey: "super-secret-value",
        defaultModel: "mock-model",
      }),
    );
    expect(providerProfile.apiKey.masked).not.toContain("super-secret-value");
    const resource = await json<{ id: string }>(
      await send(`/api/projects/${project.id}/resources`, "POST", {
        name: "Dialogue",
        fileName: "dialogue.json",
        content: JSON.stringify({
          entries: [
            { id: "a", source: "Hello {name}" },
            { id: "b", source: "Goodbye {name}" },
          ],
        }),
      }),
    );
    const profile = await json<{ id: string }>(
      await send("/api/profiles", "POST", {
        name: "HTTP profile",
        providerProfileId: providerProfile.id,
        model: "mock-model",
        sourceLanguage: "English",
        targetLanguage: "Chinese",
        systemPrompt: "Translate and preserve placeholders.",
        batch: {
          minEntries: 1,
          maxEntries: 2,
          targetSourceTokens: 500,
          respectSemanticBoundary: true,
        },
        context: {
          mode: "source",
          beforeEntries: 1,
          afterEntries: 1,
          includeCharacters: true,
          includeGlossary: true,
          includeTranslationMemory: false,
        },
        retry: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 5 },
        limits: { concurrency: 2 },
      }),
    );
    const job = await json<{ id: string }>(
      await send("/api/jobs", "POST", {
        projectId: project.id,
        resourceId: resource.id,
        profileId: profile.id,
      }),
    );
    expect((await send(`/api/jobs/${job.id}/start`, "POST")).status).toBe(200);
    await engine.waitForIdle(job.id);
    const snapshot = await json<{
      status: string;
      progress: { translated: number; total: number };
    }>(await send(`/api/jobs/${job.id}`));
    expect(snapshot.status).toBe("COMPLETED");
    expect(snapshot.progress).toMatchObject({ translated: 2, total: 2 });

    const persisted = database.listEvents(job.id);
    expect(persisted.some((event) => event.type === "job.completed")).toBe(true);
    const response = await send(`/api/jobs/${job.id}/events?after=0`);
    const reader = response.body?.getReader();
    const first = await reader?.read();
    await reader?.cancel();
    const replay = new TextDecoder().decode(first?.value);
    expect(replay).toContain("event: job.created");

    const afterFirst = await send(`/api/jobs/${job.id}/events`, "GET", undefined, {
      "last-event-id": String(persisted[0]?.id ?? 0),
    });
    const afterReader = afterFirst.body?.getReader();
    const next = await afterReader?.read();
    await afterReader?.cancel();
    const nextReplay = new TextDecoder().decode(next?.value);
    expect(nextReplay).not.toContain(`id: ${String(persisted[0]?.id)}`);
  });
});

async function json<T>(response: Response): Promise<T> {
  expect(response.ok).toBe(true);
  return (await response.json()) as T;
}
