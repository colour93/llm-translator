export const SCHEMA_VERSION = 1;

export const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS schema_meta (
    version INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, source_language TEXT NOT NULL,
    target_language TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS resources (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
    file_name TEXT, metadata_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS resource_entries (
    id TEXT PRIMARY KEY, resource_id TEXT NOT NULL, source TEXT NOT NULL, translation TEXT,
    speaker TEXT, scene TEXT, chapter TEXT, file TEXT, entry_order INTEGER NOT NULL,
    translatable INTEGER NOT NULL, placeholders_json TEXT NOT NULL, tags_json TEXT NOT NULL,
    metadata_json TEXT NOT NULL, FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_entries_resource_order ON resource_entries(resource_id, entry_order)`,
  `CREATE TABLE IF NOT EXISTS provider_profiles (
    id TEXT PRIMARY KEY, data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS translation_profiles (
    id TEXT PRIMARY KEY, data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS glossaries (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, data_json TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_glossary_project ON glossaries(project_id)`,
  `CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, data_json TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_characters_project ON characters(project_id)`,
  `CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, resource_id TEXT NOT NULL, profile_id TEXT NOT NULL,
    status TEXT NOT NULL, snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    started_at TEXT, finished_at TEXT, error TEXT,
    FOREIGN KEY(project_id) REFERENCES projects(id), FOREIGN KEY(resource_id) REFERENCES resources(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status)`,
  `CREATE TABLE IF NOT EXISTS job_batches (
    id TEXT PRIMARY KEY, job_id TEXT NOT NULL, status TEXT NOT NULL, data_json TEXT NOT NULL,
    attempt_count INTEGER NOT NULL DEFAULT 0, parent_batch_id TEXT, updated_at TEXT NOT NULL,
    FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_batches_job_status ON job_batches(job_id, status)`,
  `CREATE TABLE IF NOT EXISTS translations (
    id TEXT PRIMARY KEY, job_id TEXT NOT NULL, entry_id TEXT NOT NULL, text TEXT NOT NULL,
    status TEXT NOT NULL, source_hash TEXT NOT NULL, semantic_fingerprint TEXT NOT NULL,
    locked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(job_id, entry_id), FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_translations_job ON translations(job_id)`,
  `CREATE TABLE IF NOT EXISTS translation_attempts (
    id TEXT PRIMARY KEY, job_id TEXT NOT NULL, batch_id TEXT NOT NULL, entry_id TEXT NOT NULL,
    data_json TEXT NOT NULL, FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_entry ON translation_attempts(job_id, entry_id)`,
  `CREATE TABLE IF NOT EXISTS validation_issues (
    id TEXT PRIMARY KEY, job_id TEXT NOT NULL, entry_id TEXT, batch_id TEXT, severity TEXT NOT NULL,
    code TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT,
    FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_issues_job ON validation_issues(job_id, resolved_at)`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, job_id TEXT, timestamp TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_job_id ON events(job_id, id)`,
] as const;
