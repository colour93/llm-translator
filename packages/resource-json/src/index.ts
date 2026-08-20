import {
  ResourceParseError,
  createId,
  extractPlaceholders,
  extractTags,
  hash,
  now,
  type ParsedResource,
  type ResourceAdapter,
  type ResourceInput,
  type ResourceOutput,
  type TranslationEntry,
  type TranslationRecord,
} from "@loc/core";

interface JsonEntry {
  id?: string;
  key?: string;
  source?: string;
  text?: string;
  translation?: string;
  speaker?: string;
  scene?: string;
  chapter?: string;
  file?: string;
  translatable?: boolean;
  tags?: string[];
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export class StandardJsonAdapter implements ResourceAdapter {
  readonly type = "standard-json";

  async parse(input: ResourceInput): Promise<ParsedResource> {
    let document: unknown;
    try {
      document = JSON.parse(input.content);
    } catch (error) {
      throw new ResourceParseError("Resource is not valid JSON", {
        cause: error instanceof Error ? error.message : String(error),
      });
    }
    const rawEntries = Array.isArray(document)
      ? document
      : isRecord(document) && Array.isArray(document.entries)
        ? document.entries
        : undefined;
    if (!rawEntries) {
      throw new ResourceParseError(
        "Standard JSON must be an array or an object with an entries array",
      );
    }
    const resourceId = input.id ?? createId("resource");
    const occurrence = new Map<string, number>();
    const entries = rawEntries.map((value, order) =>
      this.#parseEntry(value, order, resourceId, input.fileName ?? input.name, occurrence),
    );
    const timestamp = now();
    const result: ParsedResource = {
      id: resourceId,
      projectId: input.projectId,
      name: input.name,
      type: this.type,
      entries,
      metadata:
        isRecord(document) && isRecord(document.metadata)
          ? { ...document.metadata, sourceShape: "envelope" }
          : { sourceShape: Array.isArray(document) ? "array" : "envelope" },
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    if (input.fileName !== undefined) result.fileName = input.fileName;
    return result;
  }

  async export(
    resource: ParsedResource,
    translations: TranslationRecord[],
  ): Promise<ResourceOutput> {
    const byEntry = new Map(translations.map((translation) => [translation.entryId, translation]));
    const entries = resource.entries.map((entry) => ({
      id: entry.id,
      source: entry.source,
      translation: byEntry.get(entry.id)?.text ?? entry.translation ?? "",
      ...(entry.speaker ? { speaker: entry.speaker } : {}),
      ...(entry.scene ? { scene: entry.scene } : {}),
      ...(entry.chapter ? { chapter: entry.chapter } : {}),
      ...(entry.file ? { file: entry.file } : {}),
      translatable: entry.translatable,
      metadata: entry.metadata,
    }));
    return {
      fileName: translatedFileName(resource.fileName ?? `${resource.name}.json`),
      mimeType: "application/json; charset=utf-8",
      content: `${JSON.stringify({ metadata: resource.metadata, entries }, null, 2)}\n`,
    };
  }

  #parseEntry(
    value: unknown,
    order: number,
    resourceId: string,
    locator: string,
    occurrence: Map<string, number>,
  ): TranslationEntry {
    if (!isRecord(value)) throw new ResourceParseError(`Entry ${order} must be an object`);
    const raw = value as JsonEntry;
    const source = typeof raw.source === "string" ? raw.source : raw.text;
    if (typeof source !== "string") {
      throw new ResourceParseError(`Entry ${order} must contain a string source or text field`);
    }
    const logical = `${locator}|${raw.chapter ?? ""}|${raw.scene ?? ""}|${raw.speaker ?? ""}|${source}`;
    const duplicateIndex = occurrence.get(logical) ?? 0;
    occurrence.set(logical, duplicateIndex + 1);
    const externalKey = typeof raw.id === "string" ? raw.id : raw.key;
    const id = externalKey
      ? `entry_${hash(`${resourceId}|key|${externalKey}`).slice(0, 24)}`
      : `entry_${hash(`${resourceId}|${logical}|duplicate:${duplicateIndex}`).slice(0, 24)}`;
    const knownKeys = new Set([
      "id",
      "key",
      "source",
      "text",
      "translation",
      "speaker",
      "scene",
      "chapter",
      "file",
      "translatable",
      "tags",
      "metadata",
    ]);
    const extra = Object.fromEntries(Object.entries(raw).filter(([key]) => !knownKeys.has(key)));
    const entry: TranslationEntry = {
      id,
      resourceId,
      source,
      order,
      translatable: raw.translatable ?? source.trim().length > 0,
      placeholders: extractPlaceholders(source),
      tags: raw.tags ?? extractTags(source),
      metadata: { ...raw.metadata, ...extra, ...(externalKey && { externalKey }) },
    };
    if (typeof raw.translation === "string") entry.translation = raw.translation;
    if (typeof raw.speaker === "string") entry.speaker = raw.speaker;
    if (typeof raw.scene === "string") entry.scene = raw.scene;
    if (typeof raw.chapter === "string") entry.chapter = raw.chapter;
    if (typeof raw.file === "string") entry.file = raw.file;
    return entry;
  }
}

const translatedFileName = (fileName: string): string => {
  const index = fileName.lastIndexOf(".");
  return index < 0
    ? `${fileName}.translated.json`
    : `${fileName.slice(0, index)}.translated${fileName.slice(index)}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object";
