import { describe, expect, test } from "bun:test";
import type { TranslationRecord } from "@loc/core";
import { StandardJsonAdapter } from "./index";

describe("StandardJsonAdapter", () => {
  test("parses stable IDs and resource metadata", async () => {
    const adapter = new StandardJsonAdapter();
    const input = {
      id: "resource_fixed",
      projectId: "project_test",
      name: "Dialogue",
      fileName: "dialogue.json",
      content: JSON.stringify({
        metadata: { chapter: "prologue" },
        entries: [
          { id: "welcome", source: "Welcome, {player}!", speaker: "guide", scene: "intro" },
          { source: "Good luck.", scene: "intro" },
        ],
      }),
    };
    const first = await adapter.parse(input);
    const second = await adapter.parse(input);
    expect(first.entries.map((entry) => entry.id)).toEqual(second.entries.map((entry) => entry.id));
    expect(first.entries[0]?.placeholders).toEqual(["{player}"]);
    expect(first.metadata.chapter).toBe("prologue");
  });

  test("exports translations aligned by stable entry ID", async () => {
    const adapter = new StandardJsonAdapter();
    const resource = await adapter.parse({
      id: "resource_fixed",
      projectId: "project_test",
      name: "Dialogue",
      content: '[{"id":"a","source":"Hello"}]',
    });
    const entryId = resource.entries[0]?.id ?? "";
    const record: TranslationRecord = {
      id: "translation_test",
      jobId: "job_test",
      entryId,
      text: "你好",
      status: "TRANSLATED",
      sourceHash: "hash",
      semanticFingerprint: "fingerprint",
      locked: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const output = await adapter.export(resource, [record]);
    expect(JSON.parse(output.content).entries[0].translation).toBe("你好");
    expect(output.fileName).toContain("translated");
  });
});
