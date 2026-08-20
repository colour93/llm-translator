import {
  ApplicationError,
  ConflictError,
  InMemoryEventBus,
  JobStateError,
  ProviderError,
  StructuredOutputError,
  assertJobTransition,
  buildContext,
  buildPrompt,
  createBatches,
  createId,
  delay,
  now,
  parseStructuredOutput,
  retryDelay,
  semanticFingerprint,
  sourceFingerprint,
  validateTranslation,
  type CharacterProfile,
  type DomainEvent,
  type EventBus,
  type GlossaryEntry,
  type JobProgress,
  type OpenAICompatibleProviderConfig,
  type PromptPreview,
  type TranslationAttempt,
  type TranslationBatch,
  type TranslationEntry,
  type TranslationJob,
  type TranslationProvider,
  type TranslationRecord,
  type ValidationFinding,
  type ValidationIssue,
} from "@loc/core";
import { LocalizationDatabase } from "@loc/database";
import { OpenAICompatibleProvider } from "@loc/provider-openai";
import { SlidingWindowRateLimiter } from "./rate-limiter";

export type ProviderFactory = (
  config: OpenAICompatibleProviderConfig,
  job: TranslationJob,
) => TranslationProvider;

export interface CreateJobInput {
  projectId: string;
  resourceId: string;
  profileId: string;
}

export class LocalizationEngine {
  readonly eventBus: EventBus;
  readonly #runners = new Map<string, Promise<void>>();
  readonly #controllers = new Map<string, Map<string, AbortController>>();
  readonly #providerFactory: ProviderFactory;

  constructor(
    readonly database: LocalizationDatabase,
    options: { eventBus?: EventBus; providerFactory?: ProviderFactory } = {},
  ) {
    this.eventBus = options.eventBus ?? new InMemoryEventBus();
    this.#providerFactory =
      options.providerFactory ?? ((config) => new OpenAICompatibleProvider(config));
  }

  createJob(input: CreateJobInput): TranslationJob {
    const project = this.database.getProject(input.projectId);
    const resource = this.database.getResource(input.resourceId);
    const profile = this.database.getProfile(input.profileId);
    this.database.getProvider(profile.providerProfileId);
    if (resource.projectId !== project.id)
      throw new ConflictError("Resource does not belong to project");
    if (
      profile.sourceLanguage !== project.sourceLanguage ||
      profile.targetLanguage !== project.targetLanguage
    ) {
      throw new ConflictError("Translation profile language pair does not match project");
    }
    const glossary = this.database.listGlossary(project.id);
    const characters = this.database.listCharacters(project.id);
    const timestamp = now();
    const jobId = createId("job");
    const fingerprint = semanticFingerprint({
      providerProfileId: profile.providerProfileId,
      model: profile.model,
      sourceLanguage: profile.sourceLanguage,
      targetLanguage: profile.targetLanguage,
      systemPrompt: profile.systemPrompt,
      projectPrompt: profile.projectPrompt,
      temperature: profile.temperature,
      context: profile.context,
      glossary: glossary.map(revisionValue),
      characters: characters.map(revisionValue),
    });
    const job: TranslationJob = {
      id: jobId,
      projectId: project.id,
      resourceId: resource.id,
      profileId: profile.id,
      status: "CREATED",
      snapshot: {
        profile: structuredClone(profile),
        providerProfileId: profile.providerProfileId,
        resourceId: resource.id,
        semanticFingerprint: fingerprint,
        glossaryRevision: maxRevision(glossary),
        characterRevision: maxRevision(characters),
        createdAt: timestamp,
      },
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const batches = createBatches(job.id, resource.entries, profile.batch, profile.context);
    this.database.saveJob(job);
    this.database.saveBatches(batches);
    void this.emit("job.created", job.id, { jobId: job.id, batches: batches.length });
    return job;
  }

  startJob(jobId: string): TranslationJob {
    const job = this.database.getJob(jobId);
    if (job.status !== "QUEUED") {
      assertJobTransition(job.status, "QUEUED");
      this.database.updateJobStatus(job.id, "QUEUED");
    }
    this.ensureRunner(job.id);
    return this.database.getJob(job.id);
  }

  pauseJob(jobId: string): TranslationJob {
    const job = this.database.getJob(jobId);
    assertJobTransition(job.status, "PAUSED");
    const updated = this.database.updateJobStatus(job.id, "PAUSED");
    void this.emit("job.paused", job.id, { jobId: job.id, policy: "graceful-finish" });
    return updated;
  }

  resumeJob(jobId: string): TranslationJob {
    const job = this.database.getJob(jobId);
    assertJobTransition(job.status, "QUEUED");
    const updated = this.database.updateJobStatus(job.id, "QUEUED");
    void this.emit("job.resumed", job.id, { jobId: job.id });
    this.ensureRunner(job.id);
    return updated;
  }

  cancelJob(jobId: string): TranslationJob {
    const job = this.database.getJob(jobId);
    assertJobTransition(job.status, "CANCELLED");
    const updated = this.database.updateJobStatus(job.id, "CANCELLED");
    for (const controller of this.#controllers.get(job.id)?.values() ?? []) {
      controller.abort(new Error("Job cancelled"));
    }
    for (const batch of this.database.listBatches(job.id, ["PENDING", "RETRYING", "RUNNING"])) {
      this.database.updateBatchStatus(batch.id, "CANCELLED");
    }
    void this.emit("job.cancelled", job.id, { jobId: job.id });
    return updated;
  }

  retryFailures(jobId: string): TranslationJob {
    const job = this.database.getJob(jobId);
    if (!["FAILED", "PAUSED"].includes(job.status)) {
      throw new JobStateError("Only FAILED or PAUSED jobs can retry failures");
    }
    const retryEntries = new Map<string, TranslationEntry>();
    for (const batch of this.database.listBatches(job.id, ["FAILED"])) {
      for (const entry of batch.entries) {
        const translation = this.database.getTranslationForEntry(job.id, entry.id);
        if (!translation || (!translation.locked && translation.status === "FAILED")) {
          retryEntries.set(entry.id, entry);
        }
      }
    }
    if (retryEntries.size === 0) throw new ConflictError("Job has no retryable failed entries");
    const resource = this.database.getResource(job.resourceId);
    const batches = createBatches(
      job.id,
      resource.entries.filter((entry) => retryEntries.has(entry.id)),
      job.snapshot.profile.batch,
      job.snapshot.profile.context,
    );
    this.database.saveBatches(batches);
    const updated = this.database.updateJobStatus(job.id, "QUEUED");
    void this.emit("job.retried", job.id, { entries: retryEntries.size, batches: batches.length });
    this.ensureRunner(job.id);
    return updated;
  }

  recover(): string[] {
    const jobIds = this.database.recoverInterruptedWork();
    for (const jobId of jobIds) {
      void this.emit("job.recovered", jobId, { jobId });
      this.ensureRunner(jobId);
    }
    return jobIds;
  }

  async waitForIdle(jobId: string): Promise<void> {
    await this.#runners.get(jobId);
  }

  getPromptPreview(jobId: string, batchId: string): PromptPreview {
    const job = this.database.getJob(jobId);
    const batch = this.database.getBatch(batchId);
    if (batch.jobId !== job.id) throw new ConflictError("Batch does not belong to job");
    return this.makePrompt(job, batch);
  }

  validateJob(jobId: string): { valid: boolean; issues: ValidationIssue[] } {
    const job = this.database.getJob(jobId);
    const entries = new Map(
      this.database.getEntries(job.resourceId).map((entry) => [entry.id, entry]),
    );
    const translations = this.database.listTranslations(job.id);
    const issues: ValidationIssue[] = [];
    for (const translation of translations) {
      const entry = entries.get(translation.entryId);
      if (!entry) continue;
      const findings = validateTranslation(entry, translation.text);
      this.database.resolveIssues(job.id, entry.id);
      for (const finding of findings) {
        const issue = this.issue(job.id, undefined, entry.id, finding);
        this.database.saveIssue(issue);
        issues.push(issue);
      }
      if (!findings.some((finding) => finding.severity === "error") && !translation.locked) {
        translation.status = "VALIDATED";
        translation.updatedAt = now();
        this.database.saveTranslation(translation);
      }
    }
    void this.emit("job.validated", job.id, {
      valid: !issues.some(isError),
      issues: issues.length,
    });
    return { valid: !issues.some(isError), issues };
  }

  editTranslation(id: string, text: string): TranslationRecord {
    const translation = this.database.getTranslation(id);
    translation.text = text;
    translation.status = translation.locked ? "LOCKED" : "TRANSLATED";
    translation.updatedAt = now();
    this.database.saveTranslation(translation, true);
    this.database.resolveIssues(translation.jobId, translation.entryId);
    void this.emit("entry.edited", translation.jobId, {
      translationId: id,
      entryId: translation.entryId,
    });
    return translation;
  }

  setTranslationLock(id: string, locked: boolean): TranslationRecord {
    const translation = this.database.getTranslation(id);
    translation.locked = locked;
    translation.status = locked ? "LOCKED" : "TRANSLATED";
    translation.updatedAt = now();
    this.database.saveTranslation(translation, true);
    void this.emit(locked ? "entry.locked" : "entry.unlocked", translation.jobId, {
      translationId: id,
      entryId: translation.entryId,
    });
    return translation;
  }

  retranslate(id: string): TranslationJob {
    const translation = this.database.getTranslation(id);
    if (translation.locked) throw new ConflictError("Locked translations cannot be retranslated");
    const job = this.database.getJob(translation.jobId);
    const entry = this.database
      .getEntries(job.resourceId)
      .find((candidate) => candidate.id === translation.entryId);
    if (!entry) throw new ConflictError("Translation source entry no longer exists");
    const batch = this.findContextBatch(job, entry);
    this.database.saveBatch(batch);
    const updated = this.database.updateJobStatus(job.id, "QUEUED");
    void this.emit("entry.retranslate.requested", job.id, { entryId: entry.id, batchId: batch.id });
    this.ensureRunner(job.id);
    return updated;
  }

  getProgress(jobId: string): JobProgress {
    return this.database.getProgress(jobId);
  }

  private ensureRunner(jobId: string): void {
    if (this.#runners.has(jobId)) return;
    const runner = this.runJob(jobId).finally(() => this.#runners.delete(jobId));
    this.#runners.set(jobId, runner);
  }

  private async runJob(jobId: string): Promise<void> {
    let job = this.database.getJob(jobId);
    if (job.status !== "QUEUED") return;
    job = this.database.updateJobStatus(job.id, "RUNNING");
    await this.emit("job.started", job.id, { jobId: job.id });
    const limits = job.snapshot.profile.limits;
    const limiter = new SlidingWindowRateLimiter(limits.requestsPerMinute, limits.tokensPerMinute);
    const active = new Set<Promise<void>>();
    try {
      while (true) {
        job = this.database.getJob(job.id);
        if (job.status === "PAUSED" || job.status === "CANCELLED") {
          await Promise.allSettled(active);
          return;
        }
        const pending = this.database.listBatches(job.id, ["PENDING"]);
        while (pending.length > 0 && active.size < limits.concurrency) {
          const batch = pending.shift();
          if (!batch) break;
          const latest = this.database.getJob(job.id);
          if (latest.status !== "RUNNING") break;
          this.database.updateBatchStatus(batch.id, "RUNNING", batch.attemptCount + 1);
          const task = this.processBatch(job, this.database.getBatch(batch.id), limiter)
            .catch(async (error: unknown) => this.failUnexpectedBatch(job, batch, error))
            .finally(() => active.delete(task));
          active.add(task);
        }
        if (active.size > 0) {
          await Promise.race(active);
          continue;
        }
        const remaining = this.database.listBatches(job.id, ["PENDING", "RUNNING", "RETRYING"]);
        if (remaining.length > 0) {
          await delay(25);
          continue;
        }
        const progress = this.database.getProgress(job.id);
        if (progress.translated >= progress.total) {
          this.database.updateJobStatus(job.id, "COMPLETED");
          await this.emit("job.completed", job.id, progress);
        } else {
          this.database.updateJobStatus(job.id, "FAILED", "Some entries exhausted retry attempts");
          await this.emit("job.failed", job.id, this.database.getProgress(job.id));
        }
        return;
      }
    } catch (error) {
      const current = this.database.getJob(job.id);
      if (!["PAUSED", "CANCELLED", "FAILED"].includes(current.status)) {
        const message = error instanceof Error ? error.message : String(error);
        this.database.updateJobStatus(job.id, "FAILED", message);
        await this.emit("job.failed", job.id, { message });
      }
    }
  }

  private async processBatch(
    job: TranslationJob,
    batch: TranslationBatch,
    limiter: SlidingWindowRateLimiter,
  ): Promise<void> {
    const pendingEntries = batch.entries.filter((entry) => {
      const existing = this.database.getTranslationForEntry(job.id, entry.id);
      return !existing || existing.sourceHash !== sourceFingerprint(entry.source);
    });
    if (pendingEntries.length === 0) {
      this.database.updateBatchStatus(batch.id, "COMPLETED");
      await this.emit("batch.completed", job.id, { batchId: batch.id, reused: true });
      return;
    }
    batch.entries = pendingEntries;
    batch.attemptCount = this.database.getBatch(batch.id).attemptCount;
    const controller = new AbortController();
    const jobControllers = this.#controllers.get(job.id) ?? new Map<string, AbortController>();
    jobControllers.set(batch.id, controller);
    this.#controllers.set(job.id, jobControllers);
    const startedAt = now();
    const started = performance.now();
    const attempts = new Map<string, TranslationAttempt>();
    for (const entry of batch.entries) {
      const attempt: TranslationAttempt = {
        id: createId("attempt"),
        jobId: job.id,
        batchId: batch.id,
        entryId: entry.id,
        attemptNumber: batch.attemptCount,
        model: job.snapshot.profile.model,
        startedAt,
      };
      attempts.set(entry.id, attempt);
      this.database.saveAttempt(attempt);
    }
    await this.emit("batch.started", job.id, {
      batchId: batch.id,
      entries: batch.entries.length,
      attempt: batch.attemptCount,
    });
    try {
      const prompt = this.makePrompt(job, batch);
      await limiter.acquire(prompt.estimatedTokens, controller.signal);
      const providerConfig = this.database.getProvider(job.snapshot.providerProfileId);
      const provider = this.#providerFactory(providerConfig, job);
      const request = {
        model: job.snapshot.profile.model,
        prompt,
        entryIds: batch.entries.map((entry) => entry.id),
        signal: controller.signal,
        ...(job.snapshot.profile.temperature !== undefined
          ? { temperature: job.snapshot.profile.temperature }
          : {}),
      };
      const response = await provider.translate(request);
      const parsed = parseStructuredOutput(response.content, request.entryIds);
      const failed = new Map<string, string>();
      for (const unknownId of parsed.unknownIds) {
        this.saveIssue(job.id, batch.id, undefined, {
          severity: "warning",
          code: "UNKNOWN_RESULT",
          message: `Provider returned unknown entry '${unknownId}'`,
        });
      }
      for (const duplicateId of parsed.duplicateIds) {
        failed.set(duplicateId, "Provider returned a duplicate result");
      }
      for (const missingId of parsed.missingIds)
        failed.set(missingId, "Provider omitted this entry");

      for (const entry of batch.entries) {
        const output = parsed.translations.get(entry.id);
        if (output === undefined) continue;
        const findings = validateTranslation(entry, output);
        for (const finding of findings) this.saveIssue(job.id, batch.id, entry.id, finding);
        const invalid = findings.some(isError);
        const attempt = attempts.get(entry.id);
        if (attempt) {
          attempt.output = output;
          attempt.finishedAt = now();
          attempt.latencyMs = Math.round(performance.now() - started);
          if (response.usage?.inputTokens !== undefined)
            attempt.inputTokens = response.usage.inputTokens;
          if (response.usage?.outputTokens !== undefined)
            attempt.outputTokens = response.usage.outputTokens;
          if (invalid) {
            attempt.error = {
              code: "VALIDATION_FAILED",
              message: findings
                .filter(isError)
                .map((finding) => finding.message)
                .join("; "),
              retryable: true,
            };
          }
          this.database.saveAttempt(attempt);
        }
        if (invalid) {
          failed.set(entry.id, "Translation failed validation");
          continue;
        }
        this.database.resolveIssues(job.id, entry.id);
        const timestamp = now();
        const existing = this.database.getTranslationForEntry(job.id, entry.id);
        const record: TranslationRecord = {
          id: existing?.id ?? createId("translation"),
          jobId: job.id,
          entryId: entry.id,
          text: output,
          status: "TRANSLATED",
          sourceHash: sourceFingerprint(entry.source),
          semanticFingerprint: job.snapshot.semanticFingerprint,
          locked: existing?.locked ?? false,
          createdAt: existing?.createdAt ?? timestamp,
          updatedAt: timestamp,
        };
        const saved = this.database.saveTranslation(record);
        if (saved) {
          await this.emit("entry.translated", job.id, {
            batchId: batch.id,
            entryId: entry.id,
            translationId: record.id,
            source: entry.source,
            text: record.text,
            speaker: entry.speaker,
            latencyMs: attempt?.latencyMs,
          });
        }
      }

      for (const [entryId, message] of failed) {
        const attempt = attempts.get(entryId);
        if (attempt && !attempt.finishedAt) {
          attempt.finishedAt = now();
          attempt.latencyMs = Math.round(performance.now() - started);
          attempt.error = { code: "PARTIAL_RESULT", message, retryable: true };
          this.database.saveAttempt(attempt);
        }
        this.saveIssue(job.id, batch.id, entryId, {
          severity: "error",
          code: parsed.missingIds.includes(entryId) ? "MISSING_RESULT" : "INVALID_RESULT",
          message,
        });
      }

      if (failed.size === 0) {
        this.database.updateBatchStatus(batch.id, "COMPLETED");
        await this.emit("batch.completed", job.id, {
          batchId: batch.id,
          entries: batch.entries.length,
        });
      } else if (batch.attemptCount < job.snapshot.profile.retry.maxAttempts) {
        this.database.updateBatchStatus(batch.id, "PARTIAL");
        const retryEntries = batch.entries.filter((entry) => failed.has(entry.id));
        const retryBatch: TranslationBatch = {
          id: createId("batch"),
          jobId: job.id,
          entries: retryEntries,
          before: batch.before,
          after: batch.after,
          ...(batch.estimatedInputTokens !== undefined
            ? { estimatedInputTokens: batch.estimatedInputTokens }
            : {}),
          status: "PENDING",
          attemptCount: batch.attemptCount,
          parentBatchId: batch.id,
        };
        this.database.saveBatch(retryBatch);
        await this.emit("batch.partial", job.id, {
          batchId: batch.id,
          succeeded: batch.entries.length - failed.size,
          failed: failed.size,
          retryBatchId: retryBatch.id,
        });
      } else {
        this.database.updateBatchStatus(batch.id, "FAILED");
        await this.emit("batch.failed", job.id, { batchId: batch.id, failed: failed.size });
      }
    } catch (error) {
      if (controller.signal.aborted && this.database.getJob(job.id).status === "CANCELLED") return;
      const retryable =
        error instanceof StructuredOutputError ||
        (error instanceof ProviderError && error.retryable) ||
        !(error instanceof ApplicationError);
      const message = error instanceof Error ? error.message : String(error);
      const code = error instanceof ApplicationError ? error.code : "UNEXPECTED_ERROR";
      for (const attempt of attempts.values()) {
        attempt.finishedAt = now();
        attempt.latencyMs = Math.round(performance.now() - started);
        attempt.error = {
          code,
          message,
          retryable,
          ...(error instanceof ProviderError && error.retryAfterMs !== undefined
            ? { retryAfterMs: error.retryAfterMs }
            : {}),
        };
        this.database.saveAttempt(attempt);
      }
      if (retryable && batch.attemptCount < job.snapshot.profile.retry.maxAttempts) {
        this.database.updateBatchStatus(batch.id, "RETRYING");
        const wait = retryDelay(
          batch.attemptCount,
          job.snapshot.profile.retry,
          error instanceof ProviderError ? error.retryAfterMs : undefined,
        );
        await this.emit("batch.retrying", job.id, {
          batchId: batch.id,
          attempt: batch.attemptCount,
          delayMs: wait,
          code,
        });
        await delay(wait, controller.signal);
        if (this.database.getJob(job.id).status === "RUNNING") {
          this.database.updateBatchStatus(batch.id, "PENDING", batch.attemptCount);
        }
      } else {
        this.database.updateBatchStatus(batch.id, "FAILED");
        for (const entry of batch.entries) {
          this.saveIssue(job.id, batch.id, entry.id, {
            severity: "error",
            code,
            message,
          });
        }
        await this.emit("batch.failed", job.id, { batchId: batch.id, code, message });
      }
    } finally {
      jobControllers.delete(batch.id);
      if (jobControllers.size === 0) this.#controllers.delete(job.id);
    }
  }

  private async failUnexpectedBatch(
    job: TranslationJob,
    batch: TranslationBatch,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    this.database.updateBatchStatus(batch.id, "FAILED");
    await this.emit("batch.failed", job.id, { batchId: batch.id, message });
  }

  private makePrompt(job: TranslationJob, batch: TranslationBatch): PromptPreview {
    const glossary = this.database.listGlossary(job.projectId);
    const characters = this.database.listCharacters(job.projectId);
    const context = buildContext(batch, glossary, characters, job.snapshot.profile.context);
    return buildPrompt(job.snapshot.profile, batch, context);
  }

  private findContextBatch(job: TranslationJob, entry: TranslationEntry): TranslationBatch {
    const existing = this.database
      .listBatches(job.id)
      .find((batch) => batch.entries.some((candidate) => candidate.id === entry.id));
    if (existing) {
      return {
        ...existing,
        id: createId("batch"),
        entries: [entry],
        status: "PENDING",
        attemptCount: 0,
        parentBatchId: existing.id,
      };
    }
    const created = createBatches(
      job.id,
      this.database.getEntries(job.resourceId),
      { ...job.snapshot.profile.batch, minEntries: 1, maxEntries: 1 },
      job.snapshot.profile.context,
    ).find((batch) => batch.entries[0]?.id === entry.id);
    if (!created) throw new ConflictError("Could not create retranslation batch");
    return created;
  }

  private issue(
    jobId: string,
    batchId: string | undefined,
    entryId: string | undefined,
    finding: ValidationFinding,
  ): ValidationIssue {
    return {
      id: createId("issue"),
      jobId,
      severity: finding.severity,
      code: finding.code,
      message: finding.message,
      createdAt: now(),
      ...(batchId !== undefined ? { batchId } : {}),
      ...(entryId !== undefined ? { entryId } : {}),
    };
  }

  private saveIssue(
    jobId: string,
    batchId: string | undefined,
    entryId: string | undefined,
    finding: ValidationFinding,
  ): void {
    const issue = this.issue(jobId, batchId, entryId, finding);
    this.database.saveIssue(issue);
    void this.emit("validation.created", jobId, issue);
  }

  private async emit(type: string, jobId: string | undefined, data: unknown): Promise<void> {
    const envelope: Omit<DomainEvent, "id"> = {
      type,
      timestamp: now(),
      data,
      ...(jobId !== undefined ? { jobId } : {}),
    };
    const event = this.database.appendEvent(envelope);
    await this.eventBus.publish(event);
  }
}

const revisionValue = (value: GlossaryEntry | CharacterProfile): unknown => ({
  id: value.id,
  revision: value.revision,
});
const maxRevision = (values: Array<{ revision: number }>): number =>
  values.reduce((maximum, value) => Math.max(maximum, value.revision), 0);
const isError = (finding: { severity: string }): boolean => finding.severity === "error";
