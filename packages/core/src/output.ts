import { StructuredOutputError } from "./errors";
import type { ParsedTranslationResult } from "./types";

interface OutputItem {
  id: string;
  text: string;
}

export function parseStructuredOutput(raw: string, expectedIds: string[]): ParsedTranslationResult {
  const json = extractJson(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new StructuredOutputError("Provider returned invalid JSON", {
      cause: error instanceof Error ? error.message : String(error),
    });
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.translations)) {
    throw new StructuredOutputError("Provider response must contain a translations array");
  }

  const expected = new Set(expectedIds);
  const translations = new Map<string, string>();
  const unknownIds: string[] = [];
  const duplicateIds: string[] = [];
  for (const value of parsed.translations) {
    if (!isOutputItem(value)) continue;
    if (!expected.has(value.id)) {
      unknownIds.push(value.id);
      continue;
    }
    if (translations.has(value.id)) {
      duplicateIds.push(value.id);
      translations.delete(value.id);
      continue;
    }
    translations.set(value.id, value.text);
  }
  const missingIds = expectedIds.filter((id) => !translations.has(id));
  return { translations, missingIds, unknownIds, duplicateIds };
}

function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced?.[1]) return fenced[1];
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  return start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object";
const isOutputItem = (value: unknown): value is OutputItem =>
  isRecord(value) && typeof value.id === "string" && typeof value.text === "string";
