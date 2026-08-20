import { describe, expect, test } from "bun:test";
import {
  JobStateError,
  assertJobTransition,
  buildContext,
  buildPrompt,
  createBatches,
  parseStructuredOutput,
  retryDelay,
  semanticFingerprint,
  validateTranslation,
  type CharacterProfile,
  type GlossaryEntry,
  type TranslationBatch,
  type TranslationEntry,
  type TranslationProfile,
} from "./index";

const entry = (
  id: string,
  order: number,
  scene = "one",
  source = `Line ${id}`,
): TranslationEntry => ({
  id,
  resourceId: "resource_test",
  source,
  order,
  scene,
  translatable: true,
  placeholders: [],
  tags: [],
  metadata: {},
});

const profile: TranslationProfile = {
  id: "profile_test",
  name: "Test profile",
  providerProfileId: "provider_test",
  model: "mock-model",
  sourceLanguage: "English",
  targetLanguage: "Chinese",
  systemPrompt: "Keep the dialogue vivid.",
  projectPrompt: "Use the official place names.",
  temperature: 0.2,
  batch: {
    minEntries: 2,
    maxEntries: 3,
    targetSourceTokens: 100,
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
  retry: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100 },
  limits: { concurrency: 2 },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("dynamic batching and context", () => {
  test("keeps semantic boundaries and selects surrounding source context", () => {
    const entries = [
      entry("a", 0, "one"),
      entry("b", 1, "one"),
      entry("c", 2, "two"),
      entry("d", 3, "two"),
    ];
    const batches = createBatches("job_test", entries, profile.batch, profile.context);
    expect(batches).toHaveLength(2);
    expect(batches[0]?.entries.map((value) => value.id)).toEqual(["a", "b"]);
    expect(batches[0]?.after.map((value) => value.id)).toEqual(["c"]);
    expect(batches[1]?.before.map((value) => value.id)).toEqual(["b"]);
  });

  test("injects only matching glossary and active speakers", () => {
    const batch: TranslationBatch = {
      id: "batch_test",
      jobId: "job_test",
      entries: [{ ...entry("a", 0, "dock", "Welcome to Moon Harbor"), speaker: "captain" }],
      before: [],
      after: [],
      status: "PENDING",
      attemptCount: 0,
    };
    const glossary: GlossaryEntry[] = [
      {
        id: "g1",
        projectId: "p",
        source: "Moon Harbor",
        target: "月港",
        enabled: true,
        revision: 1,
      },
      { id: "g2", projectId: "p", source: "Castle", target: "城堡", enabled: true, revision: 1 },
    ];
    const characters: CharacterProfile[] = [
      { id: "c1", projectId: "p", key: "captain", speakingStyle: "brisk", revision: 1 },
      { id: "c2", projectId: "p", key: "merchant", speakingStyle: "warm", revision: 1 },
    ];
    const context = buildContext(batch, glossary, characters, profile.context);
    expect(context.glossary.map((value) => value.id)).toEqual(["g1"]);
    expect(context.characters.map((value) => value.key)).toEqual(["captain"]);
    const prompt = buildPrompt(profile, batch, context);
    expect(prompt.system).toContain("Keep the dialogue vivid");
    expect(prompt.user).toContain("Moon Harbor");
    expect(prompt.user).toContain("brisk");
  });
});

describe("structured output and validation", () => {
  test("aligns translations by ID despite response order", () => {
    const parsed = parseStructuredOutput(
      '```json\n{"translations":[{"id":"b","text":"乙"},{"id":"a","text":"甲"}]}\n```',
      ["a", "b"],
    );
    expect(parsed.translations.get("a")).toBe("甲");
    expect(parsed.translations.get("b")).toBe("乙");
  });

  test("detects missing, duplicate, and unknown IDs", () => {
    const parsed = parseStructuredOutput(
      '{"translations":[{"id":"a","text":"one"},{"id":"a","text":"two"},{"id":"x","text":"x"}]}',
      ["a", "b"],
    );
    expect(parsed.duplicateIds).toEqual(["a"]);
    expect(parsed.unknownIds).toEqual(["x"]);
    expect(parsed.missingIds).toEqual(["a", "b"]);
  });

  test("detects placeholder and tag corruption", () => {
    const source = entry("a", 0, "one", "Hi {name}, <b>ready</b>?");
    source.placeholders = ["{name}"];
    source.tags = ["<b>", "</b>"];
    const findings = validateTranslation(source, "你好，<b>准备好了吗？");
    expect(findings.map((value) => value.code)).toContain("MISSING_PLACEHOLDER");
    expect(findings.map((value) => value.code)).toContain("MISSING_TAG");
  });
});

describe("fingerprints, retries, and state", () => {
  test("fingerprints are stable across object key order", () => {
    expect(semanticFingerprint({ a: 1, b: 2 })).toBe(semanticFingerprint({ b: 2, a: 1 }));
  });

  test("retry backoff is capped and respects Retry-After", () => {
    expect(retryDelay(4, profile.retry)).toBe(80);
    expect(retryDelay(8, profile.retry)).toBe(100);
    expect(retryDelay(1, profile.retry, 75)).toBe(75);
  });

  test("job state transitions reject invalid jumps", () => {
    expect(() => assertJobTransition("CREATED", "RUNNING")).toThrow(JobStateError);
    expect(() => assertJobTransition("CREATED", "QUEUED")).not.toThrow();
  });
});
