import { Database as SQLiteDatabase } from "bun:sqlite";
import {
  ConflictError,
  NotFoundError,
  now,
  type BatchStatus,
  type CharacterProfile,
  type DomainEvent,
  type GlossaryEntry,
  type JobProgress,
  type JobStatus,
  type OpenAICompatibleProviderConfig,
  type ParsedResource,
  type Project,
  type TranslationAttempt,
  type TranslationBatch,
  type TranslationEntry,
  type TranslationJob,
  type TranslationProfile,
  type TranslationRecord,
  type ValidationIssue,
} from "@loc/core";
import { SCHEMA_VERSION, schemaStatements } from "./schema";

type SqlValue = string | number | bigint | boolean | null | Uint8Array;
type SqlRow = Record<string, SqlValue>;

export class LocalizationDatabase {
  readonly sqlite: SQLiteDatabase;

  constructor(path = "localization.db") {
    this.sqlite = new SQLiteDatabase(path, { create: true, strict: true });
    this.sqlite.exec("PRAGMA foreign_keys = ON");
    this.sqlite.exec("PRAGMA journal_mode = WAL");
    this.initialize();
  }

  initialize(): void {
    this.sqlite.transaction(() => {
      for (const statement of schemaStatements) this.sqlite.exec(statement);
      const row = this.one("SELECT version FROM schema_meta LIMIT 1");
      if (!row) this.run("INSERT INTO schema_meta(version) VALUES (?)", SCHEMA_VERSION);
      else if (Number(row.version) !== SCHEMA_VERSION) {
        throw new ConflictError(
          `Database schema ${String(row.version)} is incompatible with ${SCHEMA_VERSION}`,
        );
      }
    })();
  }

  close(): void {
    this.sqlite.close();
  }

  listProjects(): Project[] {
    return this.all("SELECT * FROM projects ORDER BY updated_at DESC").map(projectFromRow);
  }

  getProject(id: string): Project {
    const row = this.one("SELECT * FROM projects WHERE id = ?", id);
    if (!row) throw new NotFoundError("Project", id);
    return projectFromRow(row);
  }

  saveProject(project: Project): void {
    this.run(
      `INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, source_language=excluded.source_language,
       target_language=excluded.target_language, updated_at=excluded.updated_at`,
      project.id,
      project.name,
      project.sourceLanguage,
      project.targetLanguage,
      project.createdAt,
      project.updatedAt,
    );
  }

  deleteProject(id: string): void {
    this.getProject(id);
    this.run("DELETE FROM projects WHERE id = ?", id);
  }

  saveResource(resource: ParsedResource): void {
    this.sqlite.transaction(() => {
      this.run(
        `INSERT INTO resources VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, file_name=excluded.file_name,
         metadata_json=excluded.metadata_json, updated_at=excluded.updated_at`,
        resource.id,
        resource.projectId,
        resource.name,
        resource.type,
        resource.fileName ?? null,
        json(resource.metadata),
        resource.createdAt,
        resource.updatedAt,
      );
      this.run("DELETE FROM resource_entries WHERE resource_id = ?", resource.id);
      for (const entry of resource.entries) this.saveEntry(entry);
    })();
  }

  private saveEntry(entry: TranslationEntry): void {
    this.run(
      `INSERT INTO resource_entries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      entry.id,
      entry.resourceId,
      entry.source,
      entry.translation ?? null,
      entry.speaker ?? null,
      entry.scene ?? null,
      entry.chapter ?? null,
      entry.file ?? null,
      entry.order,
      entry.translatable ? 1 : 0,
      json(entry.placeholders),
      json(entry.tags),
      json(entry.metadata),
    );
  }

  listResources(projectId?: string): ParsedResource[] {
    const rows = projectId
      ? this.all("SELECT * FROM resources WHERE project_id = ? ORDER BY updated_at DESC", projectId)
      : this.all("SELECT * FROM resources ORDER BY updated_at DESC");
    return rows.map((row) => resourceFromRow(row, this.getEntries(text(row.id))));
  }

  getResource(id: string): ParsedResource {
    const row = this.one("SELECT * FROM resources WHERE id = ?", id);
    if (!row) throw new NotFoundError("Resource", id);
    return resourceFromRow(row, this.getEntries(id));
  }

  getEntries(resourceId: string): TranslationEntry[] {
    return this.all(
      "SELECT * FROM resource_entries WHERE resource_id = ? ORDER BY entry_order",
      resourceId,
    ).map(entryFromRow);
  }

  listProviders(): OpenAICompatibleProviderConfig[] {
    return this.all("SELECT data_json FROM provider_profiles ORDER BY updated_at DESC").map((row) =>
      parse<OpenAICompatibleProviderConfig>(text(row.data_json)),
    );
  }

  getProvider(id: string): OpenAICompatibleProviderConfig {
    return this.getJsonEntity<OpenAICompatibleProviderConfig>("provider_profiles", "Provider", id);
  }

  saveProvider(provider: OpenAICompatibleProviderConfig): void {
    this.saveJsonEntity(
      "provider_profiles",
      provider.id,
      provider,
      provider.createdAt,
      provider.updatedAt,
    );
  }

  deleteProvider(id: string): void {
    this.getProvider(id);
    this.run("DELETE FROM provider_profiles WHERE id = ?", id);
  }

  listProfiles(): TranslationProfile[] {
    return this.all("SELECT data_json FROM translation_profiles ORDER BY updated_at DESC").map(
      (row) => parse<TranslationProfile>(text(row.data_json)),
    );
  }

  getProfile(id: string): TranslationProfile {
    return this.getJsonEntity<TranslationProfile>("translation_profiles", "Profile", id);
  }

  saveProfile(profile: TranslationProfile): void {
    this.saveJsonEntity(
      "translation_profiles",
      profile.id,
      profile,
      profile.createdAt,
      profile.updatedAt,
    );
  }

  deleteProfile(id: string): void {
    this.getProfile(id);
    this.run("DELETE FROM translation_profiles WHERE id = ?", id);
  }

  listGlossary(projectId: string): GlossaryEntry[] {
    return this.all("SELECT data_json FROM glossaries WHERE project_id = ?", projectId).map((row) =>
      parse<GlossaryEntry>(text(row.data_json)),
    );
  }

  saveGlossaryEntry(entry: GlossaryEntry): void {
    this.run(
      `INSERT INTO glossaries(id, project_id, data_json) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json`,
      entry.id,
      entry.projectId,
      json(entry),
    );
  }

  listCharacters(projectId: string): CharacterProfile[] {
    return this.all("SELECT data_json FROM characters WHERE project_id = ?", projectId).map((row) =>
      parse<CharacterProfile>(text(row.data_json)),
    );
  }

  saveCharacter(character: CharacterProfile): void {
    this.run(
      `INSERT INTO characters(id, project_id, data_json) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json`,
      character.id,
      character.projectId,
      json(character),
    );
  }

  listJobs(projectId?: string): TranslationJob[] {
    const rows = projectId
      ? this.all("SELECT * FROM jobs WHERE project_id = ? ORDER BY updated_at DESC", projectId)
      : this.all("SELECT * FROM jobs ORDER BY updated_at DESC");
    return rows.map(jobFromRow);
  }

  getJob(id: string): TranslationJob {
    const row = this.one("SELECT * FROM jobs WHERE id = ?", id);
    if (!row) throw new NotFoundError("Job", id);
    return jobFromRow(row);
  }

  saveJob(job: TranslationJob): void {
    this.run(
      `INSERT INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status=excluded.status, snapshot_json=excluded.snapshot_json,
       updated_at=excluded.updated_at, started_at=excluded.started_at, finished_at=excluded.finished_at,
       error=excluded.error`,
      job.id,
      job.projectId,
      job.resourceId,
      job.profileId,
      job.status,
      json(job.snapshot),
      job.createdAt,
      job.updatedAt,
      job.startedAt ?? null,
      job.finishedAt ?? null,
      job.error ?? null,
    );
  }

  saveBatches(batches: TranslationBatch[]): void {
    this.sqlite.transaction(() => {
      for (const batch of batches) this.saveBatch(batch);
    })();
  }

  saveBatch(batch: TranslationBatch): void {
    this.run(
      `INSERT INTO job_batches VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status=excluded.status, data_json=excluded.data_json,
       attempt_count=excluded.attempt_count, parent_batch_id=excluded.parent_batch_id,
       updated_at=excluded.updated_at`,
      batch.id,
      batch.jobId,
      batch.status,
      json(batch),
      batch.attemptCount,
      batch.parentBatchId ?? null,
      now(),
    );
  }

  getBatch(id: string): TranslationBatch {
    const row = this.one("SELECT data_json FROM job_batches WHERE id = ?", id);
    if (!row) throw new NotFoundError("Batch", id);
    return parse<TranslationBatch>(text(row.data_json));
  }

  listBatches(jobId: string, statuses?: BatchStatus[]): TranslationBatch[] {
    const rows = this.all("SELECT data_json FROM job_batches WHERE job_id = ?", jobId);
    const batches = rows.map((row) => parse<TranslationBatch>(text(row.data_json)));
    return statuses ? batches.filter((batch) => statuses.includes(batch.status)) : batches;
  }

  saveTranslation(record: TranslationRecord, overwriteLocked = false): boolean {
    const existing = this.one(
      "SELECT locked FROM translations WHERE job_id = ? AND entry_id = ?",
      record.jobId,
      record.entryId,
    );
    if (existing && Number(existing.locked) === 1 && !overwriteLocked) return false;
    this.run(
      `INSERT INTO translations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(job_id, entry_id) DO UPDATE SET text=excluded.text, status=excluded.status,
       source_hash=excluded.source_hash, semantic_fingerprint=excluded.semantic_fingerprint,
       locked=excluded.locked, updated_at=excluded.updated_at`,
      record.id,
      record.jobId,
      record.entryId,
      record.text,
      record.status,
      record.sourceHash,
      record.semanticFingerprint,
      record.locked ? 1 : 0,
      record.createdAt,
      record.updatedAt,
    );
    return true;
  }

  getTranslation(id: string): TranslationRecord {
    const row = this.one("SELECT * FROM translations WHERE id = ?", id);
    if (!row) throw new NotFoundError("Translation", id);
    return translationFromRow(row);
  }

  getTranslationForEntry(jobId: string, entryId: string): TranslationRecord | undefined {
    const row = this.one(
      "SELECT * FROM translations WHERE job_id = ? AND entry_id = ?",
      jobId,
      entryId,
    );
    return row ? translationFromRow(row) : undefined;
  }

  listTranslations(jobId: string): TranslationRecord[] {
    return this.all("SELECT * FROM translations WHERE job_id = ? ORDER BY created_at", jobId).map(
      translationFromRow,
    );
  }

  saveAttempt(attempt: TranslationAttempt): void {
    this.run(
      "INSERT OR REPLACE INTO translation_attempts VALUES (?, ?, ?, ?, ?)",
      attempt.id,
      attempt.jobId,
      attempt.batchId,
      attempt.entryId,
      json(attempt),
    );
  }

  listAttempts(jobId: string, entryId?: string): TranslationAttempt[] {
    const rows = entryId
      ? this.all(
          "SELECT data_json FROM translation_attempts WHERE job_id = ? AND entry_id = ?",
          jobId,
          entryId,
        )
      : this.all("SELECT data_json FROM translation_attempts WHERE job_id = ?", jobId);
    return rows.map((row) => parse<TranslationAttempt>(text(row.data_json)));
  }

  saveIssue(issue: ValidationIssue): void {
    this.run(
      `INSERT OR REPLACE INTO validation_issues VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      issue.id,
      issue.jobId,
      issue.entryId ?? null,
      issue.batchId ?? null,
      issue.severity,
      issue.code,
      issue.message,
      issue.createdAt,
      issue.resolvedAt ?? null,
    );
  }

  listIssues(jobId: string, unresolvedOnly = false): ValidationIssue[] {
    const rows = unresolvedOnly
      ? this.all(
          "SELECT * FROM validation_issues WHERE job_id = ? AND resolved_at IS NULL ORDER BY created_at DESC",
          jobId,
        )
      : this.all(
          "SELECT * FROM validation_issues WHERE job_id = ? ORDER BY created_at DESC",
          jobId,
        );
    return rows.map(issueFromRow);
  }

  resolveIssues(jobId: string, entryId: string): void {
    this.run(
      "UPDATE validation_issues SET resolved_at = ? WHERE job_id = ? AND entry_id = ? AND resolved_at IS NULL",
      now(),
      jobId,
      entryId,
    );
  }

  appendEvent(event: Omit<DomainEvent, "id">): DomainEvent {
    const result = this.run(
      "INSERT INTO events(type, job_id, timestamp, data_json) VALUES (?, ?, ?, ?)",
      event.type,
      event.jobId ?? null,
      event.timestamp,
      json(event.data),
    );
    return { ...event, id: Number(result.lastInsertRowid) };
  }

  listEvents(jobId: string, afterId = 0, limit = 500): DomainEvent[] {
    return this.all(
      "SELECT * FROM events WHERE job_id = ? AND id > ? ORDER BY id LIMIT ?",
      jobId,
      afterId,
      limit,
    ).map(eventFromRow);
  }

  recoverInterruptedWork(): string[] {
    const timestamp = now();
    return this.sqlite.transaction(() => {
      this.run(
        `UPDATE job_batches SET status='PENDING',
         data_json=json_set(data_json, '$.status', 'PENDING'), updated_at=?
         WHERE status IN ('RUNNING', 'RETRYING')`,
        timestamp,
      );
      this.run(`UPDATE jobs SET status='QUEUED', updated_at=? WHERE status='RUNNING'`, timestamp);
      return this.all("SELECT id FROM jobs WHERE status='QUEUED'").map((row) => text(row.id));
    })();
  }

  getProgress(jobId: string): JobProgress {
    const job = this.getJob(jobId);
    const totalRow = this.one(
      "SELECT COUNT(*) count FROM resource_entries WHERE resource_id = ? AND translatable = 1",
      job.resourceId,
    );
    const stats = this.one(
      `SELECT COUNT(*) translated,
       SUM(CASE WHEN locked=1 THEN 1 ELSE 0 END) locked
       FROM translations WHERE job_id = ?`,
      jobId,
    );
    const batchStats = this.all(
      "SELECT status, COUNT(*) count FROM job_batches WHERE job_id = ? GROUP BY status",
      jobId,
    );
    const counts = new Map(batchStats.map((row) => [text(row.status), Number(row.count)]));
    const total = Number(totalRow?.count ?? 0);
    const translated = Number(stats?.translated ?? 0);
    const failedEntries = new Set(
      this.listIssues(jobId, true)
        .filter((issue) => issue.severity === "error" && issue.entryId)
        .map((issue) => issue.entryId),
    ).size;
    return {
      jobId,
      status: job.status,
      progress: total === 0 ? 1 : translated / total,
      total,
      translated,
      failed: failedEntries,
      locked: Number(stats?.locked ?? 0),
      runningBatches: counts.get("RUNNING") ?? 0,
      pendingBatches: (counts.get("PENDING") ?? 0) + (counts.get("RETRYING") ?? 0),
    };
  }

  updateBatchStatus(id: string, status: BatchStatus, attemptCount?: number): TranslationBatch {
    const batch = this.getBatch(id);
    batch.status = status;
    if (attemptCount !== undefined) batch.attemptCount = attemptCount;
    this.saveBatch(batch);
    return batch;
  }

  updateJobStatus(id: string, status: JobStatus, error?: string): TranslationJob {
    const job = this.getJob(id);
    job.status = status;
    job.updatedAt = now();
    if (status === "RUNNING" && !job.startedAt) job.startedAt = job.updatedAt;
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(status)) job.finishedAt = job.updatedAt;
    if (error !== undefined) job.error = error;
    this.saveJob(job);
    return job;
  }

  private getJsonEntity<T>(table: string, label: string, id: string): T {
    const row = this.one(`SELECT data_json FROM ${table} WHERE id = ?`, id);
    if (!row) throw new NotFoundError(label, id);
    return parse<T>(text(row.data_json));
  }

  private saveJsonEntity(
    table: string,
    id: string,
    data: unknown,
    createdAt: string,
    updatedAt: string,
  ): void {
    this.run(
      `INSERT INTO ${table}(id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at`,
      id,
      json(data),
      createdAt,
      updatedAt,
    );
  }

  private run(sql: string, ...parameters: SqlValue[]): { lastInsertRowid: number | bigint } {
    return this.sqlite.query(sql).run(...parameters);
  }

  private one(sql: string, ...parameters: SqlValue[]): SqlRow | null {
    return this.sqlite.query(sql).get(...parameters) as SqlRow | null;
  }

  private all(sql: string, ...parameters: SqlValue[]): SqlRow[] {
    return this.sqlite.query(sql).all(...parameters) as SqlRow[];
  }
}

function projectFromRow(row: SqlRow): Project {
  return {
    id: text(row.id),
    name: text(row.name),
    sourceLanguage: text(row.source_language),
    targetLanguage: text(row.target_language),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
}

function resourceFromRow(row: SqlRow, entries: TranslationEntry[]): ParsedResource {
  const result: ParsedResource = {
    id: text(row.id),
    projectId: text(row.project_id),
    name: text(row.name),
    type: text(row.type),
    entries,
    metadata: parse<Record<string, unknown>>(text(row.metadata_json)),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
  if (row.file_name !== null) result.fileName = text(row.file_name);
  return result;
}

function entryFromRow(row: SqlRow): TranslationEntry {
  const result: TranslationEntry = {
    id: text(row.id),
    resourceId: text(row.resource_id),
    source: text(row.source),
    order: Number(row.entry_order),
    translatable: Number(row.translatable) === 1,
    placeholders: parse<string[]>(text(row.placeholders_json)),
    tags: parse<string[]>(text(row.tags_json)),
    metadata: parse<Record<string, unknown>>(text(row.metadata_json)),
  };
  optionalText(row, "translation", (value) => (result.translation = value));
  optionalText(row, "speaker", (value) => (result.speaker = value));
  optionalText(row, "scene", (value) => (result.scene = value));
  optionalText(row, "chapter", (value) => (result.chapter = value));
  optionalText(row, "file", (value) => (result.file = value));
  return result;
}

function jobFromRow(row: SqlRow): TranslationJob {
  const result: TranslationJob = {
    id: text(row.id),
    projectId: text(row.project_id),
    resourceId: text(row.resource_id),
    profileId: text(row.profile_id),
    status: text(row.status) as JobStatus,
    snapshot: parse(text(row.snapshot_json)),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
  optionalText(row, "started_at", (value) => (result.startedAt = value));
  optionalText(row, "finished_at", (value) => (result.finishedAt = value));
  optionalText(row, "error", (value) => (result.error = value));
  return result;
}

function translationFromRow(row: SqlRow): TranslationRecord {
  return {
    id: text(row.id),
    jobId: text(row.job_id),
    entryId: text(row.entry_id),
    text: text(row.text),
    status: text(row.status) as TranslationRecord["status"],
    sourceHash: text(row.source_hash),
    semanticFingerprint: text(row.semantic_fingerprint),
    locked: Number(row.locked) === 1,
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
}

function issueFromRow(row: SqlRow): ValidationIssue {
  const result: ValidationIssue = {
    id: text(row.id),
    jobId: text(row.job_id),
    severity: text(row.severity) as ValidationIssue["severity"],
    code: text(row.code),
    message: text(row.message),
    createdAt: text(row.created_at),
  };
  optionalText(row, "entry_id", (value) => (result.entryId = value));
  optionalText(row, "batch_id", (value) => (result.batchId = value));
  optionalText(row, "resolved_at", (value) => (result.resolvedAt = value));
  return result;
}

function eventFromRow(row: SqlRow): DomainEvent {
  const event: DomainEvent = {
    id: Number(row.id),
    type: text(row.type),
    timestamp: text(row.timestamp),
    data: parse(text(row.data_json)),
  };
  if (row.job_id !== null) event.jobId = text(row.job_id);
  return event;
}

const json = (value: unknown): string => JSON.stringify(value);
const parse = <T>(value: string): T => JSON.parse(value) as T;
const text = (value: SqlValue | undefined): string => String(value ?? "");
const optionalText = (row: SqlRow, key: string, setter: (value: string) => void): void => {
  if (row[key] !== null && row[key] !== undefined) setter(text(row[key]));
};
