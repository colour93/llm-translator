export type IsoDate = string;

export interface Project {
  id: string;
  name: string;
  sourceLanguage: string;
  targetLanguage: string;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface TranslationEntry {
  id: string;
  resourceId: string;
  source: string;
  translation?: string;
  speaker?: string;
  scene?: string;
  chapter?: string;
  file?: string;
  order: number;
  translatable: boolean;
  placeholders: string[];
  tags: string[];
  metadata: Record<string, unknown>;
}

export interface ParsedResource {
  id: string;
  projectId: string;
  name: string;
  type: string;
  fileName?: string;
  entries: TranslationEntry[];
  metadata: Record<string, unknown>;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface ResourceInput {
  id?: string;
  projectId: string;
  name: string;
  fileName?: string;
  content: string;
}

export interface ResourceOutput {
  fileName: string;
  mimeType: string;
  content: string;
}

export interface TranslationRecord {
  id: string;
  jobId: string;
  entryId: string;
  text: string;
  status: EntryStatus;
  sourceHash: string;
  semanticFingerprint: string;
  locked: boolean;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface ResourceAdapter<TOptions = unknown> {
  readonly type: string;
  parse(input: ResourceInput, options?: TOptions): Promise<ParsedResource>;
  export(
    resource: ParsedResource,
    translations: TranslationRecord[],
    options?: TOptions,
  ): Promise<ResourceOutput>;
  validate?(entry: TranslationEntry, translation: string): ValidationFinding[];
}

export interface SecretReference {
  kind: "stored" | "env";
  value: string;
}

export interface OpenAICompatibleProviderConfig {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: SecretReference;
  defaultModel?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface SafeProviderProfile extends Omit<OpenAICompatibleProviderConfig, "apiKey"> {
  apiKey: { kind: SecretReference["kind"]; masked: string };
}

export interface BatchConfig {
  minEntries: number;
  maxEntries: number;
  targetSourceTokens: number;
  maxPromptTokens?: number;
  respectSemanticBoundary: boolean;
}

export interface ContextConfig {
  mode: "source" | "hybrid" | "sequential";
  beforeEntries: number;
  afterEntries: number;
  maxBeforeTokens?: number;
  maxAfterTokens?: number;
  includeCharacters: boolean;
  includeGlossary: boolean;
  includeTranslationMemory: boolean;
}

export interface RetryConfig {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface ExecutionLimits {
  concurrency: number;
  requestsPerMinute?: number;
  tokensPerMinute?: number;
}

export interface TranslationProfile {
  id: string;
  name: string;
  providerProfileId: string;
  model: string;
  sourceLanguage: string;
  targetLanguage: string;
  systemPrompt: string;
  projectPrompt?: string;
  temperature?: number;
  batch: BatchConfig;
  context: ContextConfig;
  retry: RetryConfig;
  limits: ExecutionLimits;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface GlossaryEntry {
  id: string;
  projectId: string;
  source: string;
  target: string;
  description?: string;
  caseSensitive?: boolean;
  enabled: boolean;
  revision: number;
}

export interface CharacterProfile {
  id: string;
  projectId: string;
  key: string;
  displayName?: string;
  description?: string;
  speakingStyle?: string;
  translationInstructions?: string;
  revision: number;
}

export interface ContextEntry {
  id: string;
  source: string;
  translation?: string;
  speaker?: string;
  scene?: string;
}

export interface CharacterContext extends CharacterProfile {}
export interface GlossaryContext extends GlossaryEntry {}

export interface TranslationMemoryContext {
  source: string;
  target: string;
  locked: boolean;
}

export interface TranslationContext {
  before: ContextEntry[];
  after: ContextEntry[];
  characters: CharacterContext[];
  glossary: GlossaryContext[];
  memories: TranslationMemoryContext[];
  scene?: { name: string; chapter?: string };
}

export type JobStatus =
  "CREATED" | "QUEUED" | "RUNNING" | "PAUSED" | "COMPLETED" | "FAILED" | "CANCELLED";

export type BatchStatus =
  "PENDING" | "RUNNING" | "COMPLETED" | "PARTIAL" | "RETRYING" | "FAILED" | "CANCELLED";

export type EntryStatus = "PENDING" | "TRANSLATED" | "VALIDATED" | "FAILED" | "LOCKED";

export interface TranslationBatch {
  id: string;
  jobId: string;
  entries: TranslationEntry[];
  before: ContextEntry[];
  after: ContextEntry[];
  estimatedInputTokens?: number;
  status: BatchStatus;
  attemptCount: number;
  parentBatchId?: string;
}

export interface JobSnapshot {
  profile: TranslationProfile;
  providerProfileId: string;
  resourceId: string;
  semanticFingerprint: string;
  glossaryRevision: number;
  characterRevision: number;
  createdAt: IsoDate;
}

export interface TranslationJob {
  id: string;
  projectId: string;
  resourceId: string;
  profileId: string;
  status: JobStatus;
  snapshot: JobSnapshot;
  createdAt: IsoDate;
  updatedAt: IsoDate;
  startedAt?: IsoDate;
  finishedAt?: IsoDate;
  error?: string;
}

export interface TranslationAttempt {
  id: string;
  jobId: string;
  batchId: string;
  entryId: string;
  attemptNumber: number;
  model: string;
  startedAt: IsoDate;
  finishedAt?: IsoDate;
  output?: string;
  error?: AttemptError;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
}

export interface AttemptError {
  code: string;
  message: string;
  retryable: boolean;
  retryAfterMs?: number;
}

export interface ValidationIssue {
  id: string;
  jobId: string;
  entryId?: string;
  batchId?: string;
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
  createdAt: IsoDate;
  resolvedAt?: IsoDate;
}

export interface ValidationFinding {
  severity: ValidationIssue["severity"];
  code: string;
  message: string;
}

export interface DomainEvent<T = unknown> {
  id: number | string;
  type: string;
  jobId?: string;
  timestamp: IsoDate;
  data: T;
}

export interface PromptPreview {
  system: string;
  user: string;
  estimatedTokens: number;
  sections: {
    base: string;
    userSystem: string;
    project: string;
    language: string;
    format: string;
    characters: string;
    glossary: string;
    before: string;
    batch: string;
    after: string;
    output: string;
  };
}

export interface ProviderUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ProviderRequest {
  model: string;
  temperature?: number;
  prompt: PromptPreview;
  entryIds: string[];
  signal?: AbortSignal;
}

export interface ProviderResponse {
  content: string;
  usage?: ProviderUsage;
  model?: string;
}

export interface TranslationProvider {
  translate(request: ProviderRequest): Promise<ProviderResponse>;
}

export interface ParsedTranslationResult {
  translations: Map<string, string>;
  missingIds: string[];
  unknownIds: string[];
  duplicateIds: string[];
}

export interface JobProgress {
  jobId: string;
  status: JobStatus;
  progress: number;
  total: number;
  translated: number;
  failed: number;
  locked: number;
  runningBatches: number;
  pendingBatches: number;
}
