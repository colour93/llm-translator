import {
  ApplicationError,
  NotFoundError,
  ValidationError,
  createId,
  now,
  type CharacterProfile,
  type BatchConfig,
  type ContextConfig,
  type ExecutionLimits,
  type GlossaryEntry,
  type OpenAICompatibleProviderConfig,
  type Project,
  type TranslationProfile,
} from "@loc/core";
import { LocalizationDatabase } from "@loc/database";
import { LocalizationEngine } from "@loc/engine";
import { OpenAICompatibleProvider, safeProvider } from "@loc/provider-openai";
import { StandardJsonAdapter } from "@loc/resource-json";
import {
  defaultProfileValues,
  jobInputSchema,
  profileInputSchema,
  projectInputSchema,
  providerInputSchema,
  resourceInputSchema,
  zodIssues,
} from "@loc/shared";
import { z } from "zod";

export interface ApplicationOptions {
  database?: LocalizationDatabase;
  engine?: LocalizationEngine;
  corsOrigin?: string;
}

export interface LocalizationApplication {
  database: LocalizationDatabase;
  engine: LocalizationEngine;
  fetch(request: Request): Promise<Response>;
}

export function createApplication(options: ApplicationOptions = {}): LocalizationApplication {
  const database =
    options.database ?? new LocalizationDatabase(process.env.LOC_DATABASE ?? "localization.db");
  const engine = options.engine ?? new LocalizationEngine(database);
  const adapter = new StandardJsonAdapter();
  const corsOrigin = options.corsOrigin ?? process.env.LOC_CORS_ORIGIN ?? "http://127.0.0.1:4173";

  return {
    database,
    engine,
    async fetch(request: Request): Promise<Response> {
      if (request.method === "OPTIONS")
        return cors(new Response(null, { status: 204 }), corsOrigin);
      try {
        const response = await route(request, database, engine, adapter);
        return cors(response, corsOrigin);
      } catch (error) {
        const response = errorResponse(error);
        log("request.error", {
          method: request.method,
          path: new URL(request.url).pathname,
          status: response.status,
          error: error instanceof Error ? error.message : String(error),
        });
        return cors(response, corsOrigin);
      }
    },
  };
}

async function route(
  request: Request,
  database: LocalizationDatabase,
  engine: LocalizationEngine,
  adapter: StandardJsonAdapter,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (path === "/api/health" && method === "GET") {
    return json({ ok: true, timestamp: now() });
  }

  if (path === "/api/projects") {
    if (method === "GET") {
      return json(
        database.listProjects().map((project) => ({
          ...project,
          resourceCount: database.listResources(project.id).length,
          jobCount: database.listJobs(project.id).length,
        })),
      );
    }
    if (method === "POST") {
      const input = await parseBody(request, projectInputSchema);
      const timestamp = now();
      const project: Project = {
        id: createId("project"),
        ...input,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      database.saveProject(project);
      return json(project, 201);
    }
  }

  const projectMatch = match(path, /^\/api\/projects\/([^/]+)$/);
  if (projectMatch) {
    const projectId = projectMatch[1] ?? "";
    if (method === "GET") {
      const project = database.getProject(projectId);
      return json({
        ...project,
        resources: database.listResources(project.id).map(withoutEntries),
        jobs: database
          .listJobs(project.id)
          .map((job) => ({ ...job, progress: database.getProgress(job.id) })),
        glossary: database.listGlossary(project.id),
        characters: database.listCharacters(project.id),
      });
    }
    if (method === "PATCH") {
      const current = database.getProject(projectId);
      const input = await parseBody(request, projectInputSchema.partial());
      const project: Project = {
        ...current,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.sourceLanguage !== undefined ? { sourceLanguage: input.sourceLanguage } : {}),
        ...(input.targetLanguage !== undefined ? { targetLanguage: input.targetLanguage } : {}),
        updatedAt: now(),
      };
      database.saveProject(project);
      return json(project);
    }
    if (method === "DELETE") {
      database.deleteProject(projectId);
      return new Response(null, { status: 204 });
    }
  }

  const projectResources = match(path, /^\/api\/projects\/([^/]+)\/resources$/);
  if (projectResources && method === "POST") {
    const projectId = projectResources[1] ?? "";
    database.getProject(projectId);
    const input = await parseBody(request, resourceInputSchema);
    const resource = await adapter.parse({
      projectId,
      name: input.name,
      content: input.content,
      ...(input.fileName !== undefined ? { fileName: safeFileName(input.fileName) } : {}),
    });
    database.saveResource(resource);
    return json(withoutEntries(resource, resource.entries.length), 201);
  }

  const glossaryRoute = match(path, /^\/api\/projects\/([^/]+)\/glossary$/);
  if (glossaryRoute) {
    const projectId = glossaryRoute[1] ?? "";
    database.getProject(projectId);
    if (method === "GET") return json(database.listGlossary(projectId));
    if (method === "POST") {
      const input = await bodyRecord(request);
      const entry: GlossaryEntry = {
        id: createId("glossary"),
        projectId,
        source: requiredString(input.source, "source"),
        target: requiredString(input.target, "target"),
        enabled: input.enabled !== false,
        revision: 1,
        ...(typeof input.description === "string" ? { description: input.description } : {}),
        ...(typeof input.caseSensitive === "boolean" ? { caseSensitive: input.caseSensitive } : {}),
      };
      database.saveGlossaryEntry(entry);
      return json(entry, 201);
    }
  }

  const charactersRoute = match(path, /^\/api\/projects\/([^/]+)\/characters$/);
  if (charactersRoute) {
    const projectId = charactersRoute[1] ?? "";
    database.getProject(projectId);
    if (method === "GET") return json(database.listCharacters(projectId));
    if (method === "POST") {
      const input = await bodyRecord(request);
      const character: CharacterProfile = {
        id: createId("character"),
        projectId,
        key: requiredString(input.key, "key"),
        revision: 1,
        ...(typeof input.displayName === "string" ? { displayName: input.displayName } : {}),
        ...(typeof input.description === "string" ? { description: input.description } : {}),
        ...(typeof input.speakingStyle === "string" ? { speakingStyle: input.speakingStyle } : {}),
        ...(typeof input.translationInstructions === "string"
          ? { translationInstructions: input.translationInstructions }
          : {}),
      };
      database.saveCharacter(character);
      return json(character, 201);
    }
  }

  const resourceMatch = match(path, /^\/api\/resources\/([^/]+)$/);
  if (resourceMatch && method === "GET") return json(database.getResource(resourceMatch[1] ?? ""));
  const resourceEntries = match(path, /^\/api\/resources\/([^/]+)\/entries$/);
  if (resourceEntries && method === "GET")
    return json(database.getEntries(resourceEntries[1] ?? ""));
  const resourceExport = match(path, /^\/api\/resources\/([^/]+)\/export$/);
  if (resourceExport && method === "POST") {
    const resource = database.getResource(resourceExport[1] ?? "");
    const body = await optionalBodyRecord(request);
    const jobId =
      typeof body.jobId === "string" ? body.jobId : database.listJobs(resource.projectId)[0]?.id;
    const translations = jobId ? database.listTranslations(jobId) : [];
    return exportResponse(await adapter.export(resource, translations));
  }

  if (path === "/api/providers") {
    if (method === "GET") return json(database.listProviders().map(safeProvider));
    if (method === "POST") {
      const input = await parseBody(request, providerInputSchema);
      const timestamp = now();
      const provider: OpenAICompatibleProviderConfig = {
        id: createId("provider"),
        name: input.name,
        baseUrl: input.baseUrl,
        apiKey:
          typeof input.apiKey === "string" ? { kind: "stored", value: input.apiKey } : input.apiKey,
        ...(input.defaultModel !== undefined ? { defaultModel: input.defaultModel } : {}),
        ...(input.headers !== undefined ? { headers: input.headers } : {}),
        ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      database.saveProvider(provider);
      return json(safeProvider(provider), 201);
    }
  }

  const providerMatch = match(path, /^\/api\/providers\/([^/]+)$/);
  if (providerMatch) {
    const providerId = providerMatch[1] ?? "";
    if (method === "PATCH") {
      const current = database.getProvider(providerId);
      const input = await bodyRecord(request);
      const provider: OpenAICompatibleProviderConfig = {
        ...current,
        ...(typeof input.name === "string" ? { name: input.name } : {}),
        ...(typeof input.baseUrl === "string" ? { baseUrl: input.baseUrl } : {}),
        ...(typeof input.defaultModel === "string" ? { defaultModel: input.defaultModel } : {}),
        ...(typeof input.timeoutMs === "number" ? { timeoutMs: input.timeoutMs } : {}),
        ...(isStringRecord(input.headers) ? { headers: input.headers } : {}),
        ...(typeof input.apiKey === "string" && input.apiKey.length > 0
          ? { apiKey: { kind: "stored", value: input.apiKey } as const }
          : {}),
        updatedAt: now(),
      };
      providerInputSchema.parse({ ...provider, apiKey: provider.apiKey });
      database.saveProvider(provider);
      return json(safeProvider(provider));
    }
    if (method === "DELETE") {
      database.deleteProvider(providerId);
      return new Response(null, { status: 204 });
    }
  }

  const providerAction = match(path, /^\/api\/providers\/([^/]+)\/(test|models)$/);
  if (providerAction && (method === "POST" || method === "GET")) {
    const provider = new OpenAICompatibleProvider(database.getProvider(providerAction[1] ?? ""));
    return json(
      providerAction[2] === "test"
        ? await provider.testConnection(request.signal)
        : { models: await provider.listModels(request.signal) },
    );
  }

  if (path === "/api/profiles") {
    if (method === "GET") return json(database.listProfiles());
    if (method === "POST") {
      const raw = await bodyRecord(request);
      const input = profileInputSchema.parse({ ...defaultProfileValues, ...raw });
      database.getProvider(input.providerProfileId);
      const timestamp = now();
      const profile: TranslationProfile = {
        id: createId("profile"),
        name: input.name,
        providerProfileId: input.providerProfileId,
        model: input.model,
        sourceLanguage: input.sourceLanguage,
        targetLanguage: input.targetLanguage,
        systemPrompt: input.systemPrompt,
        batch: normalizeBatch(input.batch),
        context: normalizeContext(input.context),
        retry: input.retry,
        limits: normalizeLimits(input.limits),
        ...(input.projectPrompt !== undefined ? { projectPrompt: input.projectPrompt } : {}),
        ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      database.saveProfile(profile);
      return json(profile, 201);
    }
  }

  const profileMatch = match(path, /^\/api\/profiles\/([^/]+)$/);
  if (profileMatch) {
    const profileId = profileMatch[1] ?? "";
    if (method === "GET") return json(database.getProfile(profileId));
    if (method === "PATCH") {
      const current = database.getProfile(profileId);
      const patch = await bodyRecord(request);
      const input = profileInputSchema.parse({ ...current, ...patch });
      const profile: TranslationProfile = {
        id: current.id,
        name: input.name,
        providerProfileId: input.providerProfileId,
        model: input.model,
        sourceLanguage: input.sourceLanguage,
        targetLanguage: input.targetLanguage,
        systemPrompt: input.systemPrompt,
        batch: normalizeBatch(input.batch),
        context: normalizeContext(input.context),
        retry: input.retry,
        limits: normalizeLimits(input.limits),
        ...(input.projectPrompt !== undefined ? { projectPrompt: input.projectPrompt } : {}),
        ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
        createdAt: current.createdAt,
        updatedAt: now(),
      };
      database.saveProfile(profile);
      return json(profile);
    }
    if (method === "DELETE") {
      database.deleteProfile(profileId);
      return new Response(null, { status: 204 });
    }
  }

  if (path === "/api/jobs") {
    if (method === "GET") {
      return json(
        database.listJobs().map((job) => ({ ...job, progress: engine.getProgress(job.id) })),
      );
    }
    if (method === "POST") {
      const input = await parseBody(request, jobInputSchema);
      return json(engine.createJob(input), 201);
    }
  }

  const jobMatch = match(path, /^\/api\/jobs\/([^/]+)$/);
  if (jobMatch && method === "GET") {
    const job = database.getJob(jobMatch[1] ?? "");
    return json({ ...job, progress: engine.getProgress(job.id) });
  }

  const jobAction = match(path, /^\/api\/jobs\/([^/]+)\/(start|pause|resume|cancel|retry)$/);
  if (jobAction && method === "POST") {
    const jobId = jobAction[1] ?? "";
    const action = jobAction[2];
    if (action === "start") return json(engine.startJob(jobId));
    if (action === "pause") return json(engine.pauseJob(jobId));
    if (action === "resume") return json(engine.resumeJob(jobId));
    if (action === "cancel") return json(engine.cancelJob(jobId));
    return json(engine.retryFailures(jobId));
  }

  const jobCollection = match(
    path,
    /^\/api\/jobs\/([^/]+)\/(batches|translations|issues|attempts)$/,
  );
  if (jobCollection && method === "GET") {
    const jobId = jobCollection[1] ?? "";
    database.getJob(jobId);
    if (jobCollection[2] === "batches") return json(database.listBatches(jobId));
    if (jobCollection[2] === "translations") return json(database.listTranslations(jobId));
    if (jobCollection[2] === "issues") return json(database.listIssues(jobId));
    return json(database.listAttempts(jobId, url.searchParams.get("entryId") ?? undefined));
  }

  const previewMatch = match(path, /^\/api\/jobs\/([^/]+)\/batches\/([^/]+)\/prompt-preview$/);
  if (previewMatch && (method === "GET" || method === "POST")) {
    return json(engine.getPromptPreview(previewMatch[1] ?? "", previewMatch[2] ?? ""));
  }
  const eventsMatch = match(path, /^\/api\/jobs\/([^/]+)\/events$/);
  if (eventsMatch && method === "GET") {
    database.getJob(eventsMatch[1] ?? "");
    return sse(request, database, engine, eventsMatch[1] ?? "");
  }
  const validateMatch = match(path, /^\/api\/jobs\/([^/]+)\/validate$/);
  if (validateMatch && method === "POST") return json(engine.validateJob(validateMatch[1] ?? ""));
  const jobExport = match(path, /^\/api\/jobs\/([^/]+)\/export$/);
  if (jobExport && method === "POST") {
    const job = database.getJob(jobExport[1] ?? "");
    return exportResponse(
      await adapter.export(database.getResource(job.resourceId), database.listTranslations(job.id)),
    );
  }

  const translationMatch = match(path, /^\/api\/translations\/([^/]+)$/);
  if (translationMatch && method === "PATCH") {
    const body = await bodyRecord(request);
    return json(
      engine.editTranslation(translationMatch[1] ?? "", requiredString(body.text, "text")),
    );
  }
  const translationAction = match(
    path,
    /^\/api\/translations\/([^/]+)\/(lock|unlock|retranslate)$/,
  );
  if (translationAction && method === "POST") {
    const id = translationAction[1] ?? "";
    if (translationAction[2] === "lock") return json(engine.setTranslationLock(id, true));
    if (translationAction[2] === "unlock") return json(engine.setTranslationLock(id, false));
    return json(engine.retranslate(id));
  }

  throw new NotFoundError("Route", `${method} ${path}`);
}

function sse(
  request: Request,
  database: LocalizationDatabase,
  engine: LocalizationEngine,
  jobId: string,
): Response {
  const encoder = new TextEncoder();
  const headerId = Number(request.headers.get("last-event-id") ?? 0);
  const queryId = Number(new URL(request.url).searchParams.get("after") ?? 0);
  const afterId = Number.isFinite(headerId) && headerId > 0 ? headerId : queryId;
  let unsubscribe: (() => void) | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: { id: number | string; type: string; data: unknown }): void => {
        controller.enqueue(
          encoder.encode(
            `id: ${String(event.id)}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`,
          ),
        );
      };
      for (const event of database.listEvents(jobId, afterId)) send(event);
      unsubscribe = engine.eventBus.subscribe((event) => {
        if (event.jobId === jobId) send(event);
      });
      heartbeat = setInterval(() => controller.enqueue(encoder.encode(": heartbeat\n\n")), 15_000);
    },
    cancel() {
      unsubscribe?.();
      if (heartbeat) clearInterval(heartbeat);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

async function parseBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const body = await request.json().catch(() => {
    throw new ValidationError("Request body must be valid JSON");
  });
  const result = schema.safeParse(body);
  if (!result.success)
    throw new ValidationError("Request validation failed", zodIssues(result.error));
  return result.data;
}

async function bodyRecord(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => {
    throw new ValidationError("Request body must be valid JSON");
  });
  if (!isRecord(body)) throw new ValidationError("Request body must be an object");
  return body;
}

async function optionalBodyRecord(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-length")) return {};
  return bodyRecord(request);
}

function errorResponse(error: unknown): Response {
  if (error instanceof z.ZodError) {
    return json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: zodIssues(error),
        },
      },
      400,
    );
  }
  if (error instanceof ApplicationError) {
    return json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      error.status,
    );
  }
  return json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: error instanceof Error ? error.message : "Unknown error",
      },
    },
    500,
  );
}

function cors(response: Response, origin: string): Response {
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
  headers.set("access-control-allow-headers", "content-type,last-event-id");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function exportResponse(output: { fileName: string; mimeType: string; content: string }): Response {
  return new Response(output.content, {
    headers: {
      "content-type": output.mimeType,
      "content-disposition": `attachment; filename="${safeFileName(output.fileName)}"`,
    },
  });
}

function safeFileName(value: string): string {
  const name = value
    .replaceAll("\\", "/")
    .split("/")
    .at(-1)
    ?.replace(/[\r\n"<>:|?*]/g, "_");
  if (!name || name === "." || name === "..") throw new ValidationError("Invalid file name");
  return name;
}

function match(path: string, pattern: RegExp): RegExpMatchArray | null {
  return path.match(pattern);
}

function withoutEntries(resource: { entries: unknown[] }, entryCount = resource.entries.length) {
  const { entries: _entries, ...summary } = resource;
  return { ...summary, entryCount };
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`${field} must be a non-empty string`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === "string");
}

function normalizeBatch(input: {
  minEntries: number;
  maxEntries: number;
  targetSourceTokens: number;
  maxPromptTokens?: number | undefined;
  respectSemanticBoundary: boolean;
}): BatchConfig {
  return {
    minEntries: input.minEntries,
    maxEntries: input.maxEntries,
    targetSourceTokens: input.targetSourceTokens,
    respectSemanticBoundary: input.respectSemanticBoundary,
    ...(input.maxPromptTokens !== undefined ? { maxPromptTokens: input.maxPromptTokens } : {}),
  };
}

function normalizeContext(input: {
  mode: "source" | "hybrid" | "sequential";
  beforeEntries: number;
  afterEntries: number;
  maxBeforeTokens?: number | undefined;
  maxAfterTokens?: number | undefined;
  includeCharacters: boolean;
  includeGlossary: boolean;
  includeTranslationMemory: boolean;
}): ContextConfig {
  return {
    mode: input.mode,
    beforeEntries: input.beforeEntries,
    afterEntries: input.afterEntries,
    includeCharacters: input.includeCharacters,
    includeGlossary: input.includeGlossary,
    includeTranslationMemory: input.includeTranslationMemory,
    ...(input.maxBeforeTokens !== undefined ? { maxBeforeTokens: input.maxBeforeTokens } : {}),
    ...(input.maxAfterTokens !== undefined ? { maxAfterTokens: input.maxAfterTokens } : {}),
  };
}

function normalizeLimits(input: {
  concurrency: number;
  requestsPerMinute?: number | undefined;
  tokensPerMinute?: number | undefined;
}): ExecutionLimits {
  return {
    concurrency: input.concurrency,
    ...(input.requestsPerMinute !== undefined
      ? { requestsPerMinute: input.requestsPerMinute }
      : {}),
    ...(input.tokensPerMinute !== undefined ? { tokensPerMinute: input.tokensPerMinute } : {}),
  };
}

function log(type: string, data: Record<string, unknown>): void {
  process.stderr.write(`${JSON.stringify({ timestamp: now(), type, ...data })}\n`);
}
