import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ProviderRateLimitError,
  createId,
  now,
  sourceFingerprint,
  type OpenAICompatibleProviderConfig,
  type Project,
  type ProviderRequest,
  type ProviderResponse,
  type TranslationProfile,
  type TranslationProvider,
  type TranslationRecord,
} from "@loc/core";
import { LocalizationDatabase } from "@loc/database";
import { StandardJsonAdapter } from "@loc/resource-json";
import { LocalizationEngine, type ProviderFactory } from "./index";

const databases: LocalizationDatabase[] = [];
afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("LocalizationEngine integration", () => {
  test("executes multiple batches concurrently", async () => {
    const { database, job } = await seeded(6, { maxEntries: 2, concurrency: 3 });
    let active = 0;
    let peak = 0;
    const provider: TranslationProvider = {
      async translate(request) {
        active += 1;
        peak = Math.max(peak, active);
        await Bun.sleep(25);
        active -= 1;
        return translated(request);
      },
    };
    const engine = new LocalizationEngine(database, { providerFactory: () => provider });
    engine.startJob(job.id);
    await engine.waitForIdle(job.id);
    expect(peak).toBeGreaterThan(1);
    expect(database.getJob(job.id).status).toBe("COMPLETED");
  });

  test("persists successful entries and retries only missing partial results", async () => {
    const { database, job } = await seeded(2, { maxEntries: 2, concurrency: 1 });
    const calls: string[][] = [];
    const provider: TranslationProvider = {
      async translate(request) {
        calls.push(request.entryIds);
        return calls.length === 1
          ? {
              content: JSON.stringify({
                translations: [{ id: request.entryIds[0], text: "done" }],
              }),
            }
          : translated(request);
      },
    };
    const engine = new LocalizationEngine(database, { providerFactory: () => provider });
    engine.startJob(job.id);
    await engine.waitForIdle(job.id);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toHaveLength(1);
    expect(calls[1]?.[0]).not.toBe(calls[0]?.[0]);
    expect(database.listTranslations(job.id)).toHaveLength(2);
  });

  test("honors rate-limit retry errors", async () => {
    const { database, job } = await seeded(1, { maxEntries: 1, concurrency: 1 });
    let calls = 0;
    const provider: TranslationProvider = {
      async translate(request) {
        calls += 1;
        if (calls === 1) throw new ProviderRateLimitError("slow down", 1);
        return translated(request);
      },
    };
    const engine = new LocalizationEngine(database, { providerFactory: () => provider });
    engine.startJob(job.id);
    await engine.waitForIdle(job.id);
    expect(calls).toBe(2);
    expect(database.getJob(job.id).status).toBe("COMPLETED");
  });

  test("pause stops new dispatch and resume finishes pending batches", async () => {
    const { database, job } = await seeded(4, { maxEntries: 2, concurrency: 1 });
    let release: (() => void) | undefined;
    let calls = 0;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const provider: TranslationProvider = {
      async translate(request) {
        calls += 1;
        if (calls === 1) await gate;
        return translated(request);
      },
    };
    const engine = new LocalizationEngine(database, { providerFactory: () => provider });
    engine.startJob(job.id);
    await waitFor(() => database.getProgress(job.id).runningBatches === 1);
    engine.pauseJob(job.id);
    release?.();
    await engine.waitForIdle(job.id);
    expect(calls).toBe(1);
    expect(database.getJob(job.id).status).toBe("PAUSED");
    engine.resumeJob(job.id);
    await engine.waitForIdle(job.id);
    expect(database.getJob(job.id).status).toBe("COMPLETED");
  });

  test("recovers interrupted batches without regenerating completed entries", async () => {
    const directory = mkdtempSync(join(tmpdir(), "loc-recovery-"));
    const path = join(directory, "state.db");
    const first = new LocalizationDatabase(path);
    const { job } = await seedInto(first, 4, { maxEntries: 2, concurrency: 1 });
    const batches = first.listBatches(job.id);
    const completed = batches[0];
    const interrupted = batches[1];
    if (!completed || !interrupted) throw new Error("Expected two batches");
    for (const entry of completed.entries) {
      const timestamp = now();
      const record: TranslationRecord = {
        id: createId("translation"),
        jobId: job.id,
        entryId: entry.id,
        text: `T:${entry.source}`,
        status: "TRANSLATED",
        sourceHash: sourceFingerprint(entry.source),
        semanticFingerprint: job.snapshot.semanticFingerprint,
        locked: false,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      first.saveTranslation(record);
    }
    first.updateBatchStatus(completed.id, "COMPLETED");
    first.updateBatchStatus(interrupted.id, "RUNNING");
    first.updateJobStatus(job.id, "RUNNING");
    first.close();

    const second = new LocalizationDatabase(path);
    databases.push(second);
    const requestedIds: string[] = [];
    const provider: TranslationProvider = {
      async translate(request) {
        requestedIds.push(...request.entryIds);
        return translated(request);
      },
    };
    const engine = new LocalizationEngine(second, { providerFactory: () => provider });
    expect(engine.recover()).toEqual([job.id]);
    await engine.waitForIdle(job.id);
    expect(requestedIds.sort()).toEqual(interrupted.entries.map((entry) => entry.id).sort());
    expect(second.listTranslations(job.id)).toHaveLength(4);
    expect(second.getJob(job.id).status).toBe("COMPLETED");
  });
});

function translated(request: ProviderRequest): ProviderResponse {
  return {
    content: JSON.stringify({
      translations: request.entryIds.map((id) => ({ id, text: `translated:${id}` })),
    }),
    usage: { inputTokens: 10, outputTokens: 5 },
  };
}

async function seeded(count: number, options: { maxEntries: number; concurrency: number }) {
  const database = new LocalizationDatabase(":memory:");
  databases.push(database);
  const result = await seedInto(database, count, options);
  return { database, ...result };
}

async function seedInto(
  database: LocalizationDatabase,
  count: number,
  options: { maxEntries: number; concurrency: number },
) {
  const timestamp = now();
  const project: Project = {
    id: "project_test",
    name: "Test",
    sourceLanguage: "English",
    targetLanguage: "Chinese",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  database.saveProject(project);
  const adapter = new StandardJsonAdapter();
  const resource = await adapter.parse({
    id: "resource_test",
    projectId: project.id,
    name: "Dialogue",
    content: JSON.stringify({
      entries: Array.from({ length: count }, (_, index) => ({
        id: `line-${index}`,
        source: `Line ${index}`,
        scene: "scene",
      })),
    }),
  });
  database.saveResource(resource);
  const provider: OpenAICompatibleProviderConfig = {
    id: "provider_test",
    name: "Mock",
    baseUrl: "http://127.0.0.1:1/v1",
    apiKey: { kind: "stored", value: "secret" },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  database.saveProvider(provider);
  const profile: TranslationProfile = {
    id: "profile_test",
    name: "Test",
    providerProfileId: provider.id,
    model: "mock",
    sourceLanguage: "English",
    targetLanguage: "Chinese",
    systemPrompt: "Translate.",
    batch: {
      minEntries: 1,
      maxEntries: options.maxEntries,
      targetSourceTokens: 1000,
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
    retry: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 5 },
    limits: { concurrency: options.concurrency },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  database.saveProfile(profile);
  const engine = new LocalizationEngine(database, {
    providerFactory: (() => ({ translate: async () => ({ content: "" }) })) as ProviderFactory,
  });
  return {
    job: engine.createJob({
      projectId: project.id,
      resourceId: resource.id,
      profileId: profile.id,
    }),
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("Condition timed out");
    await Bun.sleep(5);
  }
}
