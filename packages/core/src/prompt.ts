import type {
  PromptPreview,
  TranslationBatch,
  TranslationContext,
  TranslationProfile,
} from "./types";
import { estimateTokens } from "./utils";

const BASE =
  "You are a professional game localization translator. Preserve meaning, voice, intent, formatting, and continuity. Translate only the requested entries.";

export function buildPrompt(
  profile: TranslationProfile,
  batch: TranslationBatch,
  context: TranslationContext,
): PromptPreview {
  const sections = {
    base: BASE,
    userSystem: profile.systemPrompt,
    project: profile.projectPrompt ?? "No additional project instructions.",
    language: `Translate from ${profile.sourceLanguage} to ${profile.targetLanguage}.`,
    format:
      "Preserve every placeholder and markup tag exactly. Do not translate identifiers. Return one result per requested ID.",
    characters:
      context.characters.length > 0
        ? JSON.stringify(
            context.characters.map((character) => ({
              key: character.key,
              name: character.displayName,
              description: character.description,
              speakingStyle: character.speakingStyle,
              instructions: character.translationInstructions,
            })),
            null,
            2,
          )
        : "None.",
    glossary:
      context.glossary.length > 0
        ? JSON.stringify(
            context.glossary.map((item) => ({
              source: item.source,
              target: item.target,
              description: item.description,
            })),
            null,
            2,
          )
        : "None.",
    before: serializeContext(context.before),
    batch: JSON.stringify(
      batch.entries.map((entry) => ({
        id: entry.id,
        source: entry.source,
        speaker: entry.speaker,
        scene: entry.scene,
        placeholders: entry.placeholders,
        tags: entry.tags,
      })),
      null,
      2,
    ),
    after: serializeContext(context.after),
    output:
      'Return JSON only: {"translations":[{"id":"entry-id","text":"translated text"}]}. Do not add unknown IDs, omit IDs, or use markdown fences.',
  };
  const system = [
    sections.base,
    sections.userSystem,
    sections.project,
    sections.language,
    sections.format,
  ]
    .filter(Boolean)
    .join("\n\n");
  const user = [
    section("CHARACTER PROFILES", sections.characters),
    section("GLOSSARY", sections.glossary),
    section("BEFORE CONTEXT (reference only)", sections.before),
    section("CURRENT BATCH (translate)", sections.batch),
    section("AFTER CONTEXT (reference only)", sections.after),
    section("OUTPUT CONTRACT", sections.output),
  ].join("\n\n");
  return { system, user, estimatedTokens: estimateTokens(`${system}\n${user}`), sections };
}

const section = (title: string, content: string): string => `## ${title}\n${content}`;
const serializeContext = (entries: TranslationContext["before"]): string =>
  entries.length === 0 ? "None." : JSON.stringify(entries, null, 2);
