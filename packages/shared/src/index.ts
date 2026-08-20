import { z } from "zod";

export const projectInputSchema = z.object({
  name: z.string().trim().min(1),
  sourceLanguage: z.string().trim().min(1),
  targetLanguage: z.string().trim().min(1),
});

export const resourceInputSchema = z.object({
  name: z.string().trim().min(1),
  fileName: z.string().trim().optional(),
  content: z.string().min(1),
  adapter: z.literal("standard-json").default("standard-json"),
});

export const providerInputSchema = z.object({
  name: z.string().trim().min(1),
  baseUrl: z.url(),
  apiKey: z.union([
    z.string().min(1),
    z.object({ kind: z.enum(["stored", "env"]), value: z.string().min(1) }),
  ]),
  defaultModel: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  timeoutMs: z.number().int().positive().max(600_000).optional(),
});

export const defaultProfileValues = {
  batch: {
    minEntries: 3,
    maxEntries: 20,
    targetSourceTokens: 1200,
    maxPromptTokens: 8192,
    respectSemanticBoundary: true,
  },
  context: {
    mode: "source" as const,
    beforeEntries: 5,
    afterEntries: 5,
    maxBeforeTokens: 600,
    maxAfterTokens: 600,
    includeCharacters: true,
    includeGlossary: true,
    includeTranslationMemory: false,
  },
  retry: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000 },
  limits: { concurrency: 3, requestsPerMinute: 60 },
};

export const profileInputSchema = z.object({
  name: z.string().trim().min(1),
  providerProfileId: z.string().min(1),
  model: z.string().min(1),
  sourceLanguage: z.string().min(1),
  targetLanguage: z.string().min(1),
  systemPrompt: z.string().min(1),
  projectPrompt: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  batch: z.object({
    minEntries: z.number().int().positive(),
    maxEntries: z.number().int().positive(),
    targetSourceTokens: z.number().int().positive(),
    maxPromptTokens: z.number().int().positive().optional(),
    respectSemanticBoundary: z.boolean(),
  }),
  context: z.object({
    mode: z.enum(["source", "hybrid", "sequential"]),
    beforeEntries: z.number().int().nonnegative(),
    afterEntries: z.number().int().nonnegative(),
    maxBeforeTokens: z.number().int().positive().optional(),
    maxAfterTokens: z.number().int().positive().optional(),
    includeCharacters: z.boolean(),
    includeGlossary: z.boolean(),
    includeTranslationMemory: z.boolean(),
  }),
  retry: z.object({
    maxAttempts: z.number().int().positive().max(10),
    baseDelayMs: z.number().int().nonnegative(),
    maxDelayMs: z.number().int().positive(),
  }),
  limits: z.object({
    concurrency: z.number().int().positive().max(32),
    requestsPerMinute: z.number().int().positive().optional(),
    tokensPerMinute: z.number().int().positive().optional(),
  }),
});

export const jobInputSchema = z.object({
  projectId: z.string().min(1),
  resourceId: z.string().min(1),
  profileId: z.string().min(1),
});

export function zodIssues(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
}
