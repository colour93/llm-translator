import type { TranslationEntry, ValidationFinding } from "./types";

const PLACEHOLDER_PATTERN = /(?:\{[^{}]+\}|%\d*\$?[a-zA-Z]|\$\{[^{}]+\}|\[[A-Z_][A-Z0-9_]*\])/g;
const TAG_PATTERN = /<\/?[a-zA-Z][^>]*>|\[[a-zA-Z]+(?:=[^\]]+)?\]|\[\/[a-zA-Z]+\]/g;

export const extractPlaceholders = (text: string): string[] => [
  ...(text.match(PLACEHOLDER_PATTERN) ?? []),
];
export const extractTags = (text: string): string[] => [...(text.match(TAG_PATTERN) ?? [])];

export function validateTranslation(
  entry: TranslationEntry,
  translation: string,
): ValidationFinding[] {
  const findings: ValidationFinding[] = [];
  if (translation.trim().length === 0) {
    findings.push({
      severity: "error",
      code: "EMPTY_TRANSLATION",
      message: "Translation is empty",
    });
  }
  compareTokens(entry.placeholders, extractPlaceholders(translation), "PLACEHOLDER", findings);
  compareTokens(entry.tags, extractTags(translation), "TAG", findings);
  if (entry.source.length > 20 && translation.length > entry.source.length * 5) {
    findings.push({
      severity: "warning",
      code: "ABNORMAL_LENGTH",
      message: "Translation is more than five times longer than the source",
    });
  }
  return findings;
}

function compareTokens(
  expected: string[],
  actual: string[],
  kind: "PLACEHOLDER" | "TAG",
  findings: ValidationFinding[],
): void {
  const expectedCounts = counts(expected);
  const actualCounts = counts(actual);
  for (const [token, count] of expectedCounts) {
    if ((actualCounts.get(token) ?? 0) < count) {
      findings.push({
        severity: "error",
        code: `MISSING_${kind}`,
        message: `Missing ${kind.toLowerCase()} '${token}'`,
      });
    }
  }
  for (const [token, count] of actualCounts) {
    if ((expectedCounts.get(token) ?? 0) < count) {
      findings.push({
        severity: "error",
        code: `UNEXPECTED_${kind}`,
        message: `Unexpected ${kind.toLowerCase()} '${token}'`,
      });
    }
  }
}

function counts(values: string[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return result;
}
