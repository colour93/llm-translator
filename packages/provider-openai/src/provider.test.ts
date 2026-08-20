import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { OpenAICompatibleProviderConfig } from "@loc/core";
import { OpenAICompatibleProvider, parseRetryAfter, safeProvider } from "./index";

let server: ReturnType<typeof Bun.serve>;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/v1/models") return Response.json({ data: [{ id: "mock-model" }] });
      const body = (await request.json()) as { messages: Array<{ content: string }> };
      expect(request.headers.get("authorization")).toBe("Bearer secret-value");
      expect(body.messages).toHaveLength(2);
      return Response.json({
        model: "mock-model",
        choices: [{ message: { content: '{"translations":[{"id":"a","text":"甲"}]}' } }],
        usage: { prompt_tokens: 12, completion_tokens: 4 },
      });
    },
  });
});

afterAll(() => server.stop(true));

const config = (): OpenAICompatibleProviderConfig => ({
  id: "provider_test",
  name: "Mock",
  baseUrl: `${server.url.href}v1`,
  apiKey: { kind: "stored", value: "secret-value" },
  defaultModel: "mock-model",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("OpenAI-compatible provider", () => {
  test("uses custom endpoint and parses content and usage", async () => {
    const provider = new OpenAICompatibleProvider(config());
    const response = await provider.translate({
      model: "mock-model",
      prompt: {
        system: "system",
        user: "user",
        estimatedTokens: 10,
        sections: {
          base: "",
          userSystem: "",
          project: "",
          language: "",
          format: "",
          characters: "",
          glossary: "",
          before: "",
          batch: "",
          after: "",
          output: "",
        },
      },
      entryIds: ["a"],
    });
    expect(response.content).toContain("translations");
    expect(response.usage?.inputTokens).toBe(12);
    expect(await provider.listModels()).toEqual(["mock-model"]);
  });

  test("masks stored secrets and parses Retry-After", () => {
    expect(safeProvider(config()).apiKey.masked).not.toContain("secret-value");
    expect(parseRetryAfter("2")).toBe(2000);
  });
});
