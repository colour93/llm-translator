import type {
  CharacterProfile,
  GlossaryEntry,
  JobProgress,
  ParsedResource,
  Project,
  SafeProviderProfile,
  TranslationAttempt,
  TranslationBatch,
  TranslationJob,
  TranslationProfile,
  TranslationRecord,
  ValidationIssue,
} from "@loc/core";

export type ProjectSummary = Project & { resourceCount: number; jobCount: number };
export type ResourceSummary = Omit<ParsedResource, "entries"> & { entryCount: number };
export type ProjectDetail = Project & {
  resources: ResourceSummary[];
  jobs: Array<TranslationJob & { progress: JobProgress }>;
  glossary: GlossaryEntry[];
  characters: CharacterProfile[];
};
export type JobDetail = TranslationJob & { progress: JobProgress };
export type JobListItem = TranslationJob & { progress: JobProgress };

export type {
  CharacterProfile,
  GlossaryEntry,
  JobProgress,
  ParsedResource,
  SafeProviderProfile,
  TranslationAttempt,
  TranslationBatch,
  TranslationProfile,
  TranslationRecord,
  ValidationIssue,
};
