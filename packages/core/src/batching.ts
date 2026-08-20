import type {
  BatchConfig,
  CharacterProfile,
  ContextConfig,
  ContextEntry,
  GlossaryEntry,
  TranslationBatch,
  TranslationContext,
  TranslationEntry,
} from "./types";
import { createId, estimateTokens } from "./utils";

const boundaryKey = (entry: TranslationEntry): string =>
  `${entry.chapter ?? ""}\u0000${entry.scene ?? ""}\u0000${String(entry.metadata.block ?? "")}`;

export function createBatches(
  jobId: string,
  entries: TranslationEntry[],
  batchConfig: BatchConfig,
  contextConfig: ContextConfig,
): TranslationBatch[] {
  const candidates = entries.filter((entry) => entry.translatable);
  const groups: TranslationEntry[][] = [];
  let current: TranslationEntry[] = [];
  let tokens = 0;

  const flush = (): void => {
    if (current.length > 0) groups.push(current);
    current = [];
    tokens = 0;
  };

  for (const entry of candidates) {
    const entryTokens = estimateTokens(entry.source) + 12;
    const crossedBoundary =
      batchConfig.respectSemanticBoundary &&
      current.length >= batchConfig.minEntries &&
      current[0] !== undefined &&
      boundaryKey(current[0]) !== boundaryKey(entry);
    const exceedsCount = current.length >= batchConfig.maxEntries;
    const exceedsTarget =
      current.length >= batchConfig.minEntries &&
      tokens + entryTokens > batchConfig.targetSourceTokens;
    const exceedsPrompt =
      batchConfig.maxPromptTokens !== undefined &&
      current.length >= batchConfig.minEntries &&
      tokens + entryTokens + 800 > batchConfig.maxPromptTokens;
    if (crossedBoundary || exceedsCount || exceedsTarget || exceedsPrompt) flush();
    current.push(entry);
    tokens += entryTokens;
  }
  flush();

  const position = new Map(entries.map((entry, index) => [entry.id, index]));
  return groups.map((batchEntries) => {
    const first = position.get(batchEntries[0]?.id ?? "") ?? 0;
    const last = position.get(batchEntries.at(-1)?.id ?? "") ?? first;
    const before = selectWindow(
      entries,
      first - 1,
      -1,
      contextConfig.beforeEntries,
      contextConfig.maxBeforeTokens,
    );
    const after = selectWindow(
      entries,
      last + 1,
      1,
      contextConfig.afterEntries,
      contextConfig.maxAfterTokens,
    );
    return {
      id: createId("batch"),
      jobId,
      entries: batchEntries,
      before,
      after,
      estimatedInputTokens: tokensFor(batchEntries, before, after),
      status: "PENDING" as const,
      attemptCount: 0,
    };
  });
}

function selectWindow(
  entries: TranslationEntry[],
  start: number,
  direction: -1 | 1,
  limit: number,
  tokenLimit?: number,
): ContextEntry[] {
  const selected: ContextEntry[] = [];
  let used = 0;
  for (
    let index = start;
    index >= 0 && index < entries.length && selected.length < limit;
    index += direction
  ) {
    const entry = entries[index];
    if (!entry) continue;
    const cost = estimateTokens(entry.source);
    if (tokenLimit !== undefined && used + cost > tokenLimit) break;
    const contextEntry: ContextEntry = { id: entry.id, source: entry.source };
    if (entry.translation !== undefined) contextEntry.translation = entry.translation;
    if (entry.speaker !== undefined) contextEntry.speaker = entry.speaker;
    if (entry.scene !== undefined) contextEntry.scene = entry.scene;
    selected.push(contextEntry);
    used += cost;
  }
  return direction === -1 ? selected.reverse() : selected;
}

const tokensFor = (
  entries: TranslationEntry[],
  before: ContextEntry[],
  after: ContextEntry[],
): number =>
  800 +
  [...entries, ...before, ...after].reduce(
    (total, entry) => total + estimateTokens(entry.source) + 8,
    0,
  );

export function buildContext(
  batch: TranslationBatch,
  glossary: GlossaryEntry[],
  characters: CharacterProfile[],
  config: ContextConfig,
): TranslationContext {
  const combinedSource = batch.entries.map((entry) => entry.source).join("\n");
  const speakers = new Set(batch.entries.map((entry) => entry.speaker).filter(Boolean));
  const matchedGlossary = config.includeGlossary
    ? glossary.filter((item) => item.enabled && includesTerm(combinedSource, item))
    : [];
  const matchedCharacters = config.includeCharacters
    ? characters.filter((character) => speakers.has(character.key))
    : [];
  const first = batch.entries[0];
  return {
    before: batch.before,
    after: batch.after,
    characters: matchedCharacters,
    glossary: matchedGlossary,
    memories: [],
    ...(first?.scene
      ? { scene: { name: first.scene, ...(first.chapter ? { chapter: first.chapter } : {}) } }
      : {}),
  };
}

function includesTerm(source: string, item: GlossaryEntry): boolean {
  return item.caseSensitive
    ? source.includes(item.source)
    : source.toLocaleLowerCase().includes(item.source.toLocaleLowerCase());
}
