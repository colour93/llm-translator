import {
  ProviderAuthenticationError,
  ProviderError,
  ProviderRateLimitError,
  ProviderTimeoutError,
  ValidationError,
  type OpenAICompatibleProviderConfig,
  type ProviderRequest,
  type ProviderResponse,
  type SafeProviderProfile,
  type TranslationProvider,
} from "@loc/core";

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string | Array<{ type: string; text?: string }> } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

interface ModelsResponse {
  data?: Array<{ id?: string }>;
}

export class OpenAICompatibleProvider implements TranslationProvider {
  constructor(private readonly config: OpenAICompatibleProviderConfig) {}

  async translate(request: ProviderRequest): Promise<ProviderResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(new Error("Provider request timed out")),
      this.timeoutMs,
    );
    const relayAbort = (): void => controller.abort(request.signal?.reason);
    request.signal?.addEventListener("abort", relayAbort, { once: true });
    try {
      const response = await fetch(this.url("/chat/completions"), {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          model: request.model,
          temperature: request.temperature ?? 0.2,
          messages: [
            { role: "system", content: request.prompt.system },
            { role: "user", content: request.prompt.user },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "translation_batch",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["translations"],
                properties: {
                  translations: {
                    type: "array",
                    items: {
                      type: "object",
                      additionalProperties: false,
                      required: ["id", "text"],
                      properties: { id: { type: "string" }, text: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
        }),
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => ({}))) as ChatCompletionResponse;
      if (!response.ok) throw classifyHttpError(response, payload.error?.message);
      const content = normalizeContent(payload.choices?.[0]?.message?.content);
      if (!content)
        throw new ProviderError("PROVIDER_EMPTY_RESPONSE", "Provider returned no content", true);
      const result: ProviderResponse = { content };
      if (payload.model !== undefined) result.model = payload.model;
      if (payload.usage) {
        result.usage = {
          ...(payload.usage.prompt_tokens !== undefined
            ? { inputTokens: payload.usage.prompt_tokens }
            : {}),
          ...(payload.usage.completion_tokens !== undefined
            ? { outputTokens: payload.usage.completion_tokens }
            : {}),
        };
      }
      return result;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (controller.signal.aborted && !request.signal?.aborted) {
        throw new ProviderTimeoutError("Provider request timed out");
      }
      if (request.signal?.aborted) throw request.signal.reason;
      throw new ProviderError(
        "PROVIDER_NETWORK",
        error instanceof Error ? error.message : "Provider network request failed",
        true,
      );
    } finally {
      clearTimeout(timeout);
      request.signal?.removeEventListener("abort", relayAbort);
    }
  }

  async testConnection(signal?: AbortSignal): Promise<{ ok: true; models: string[] }> {
    return { ok: true, models: await this.listModels(signal) };
  }

  async listModels(signal?: AbortSignal): Promise<string[]> {
    const response = await fetch(this.url("/models"), {
      headers: this.headers(),
      ...(signal !== undefined ? { signal } : {}),
    });
    const payload = (await response.json().catch(() => ({}))) as ModelsResponse & {
      error?: { message?: string };
    };
    if (!response.ok) throw classifyHttpError(response, payload.error?.message);
    return (payload.data ?? [])
      .map((model) => model.id)
      .filter((id): id is string => typeof id === "string");
  }

  private get timeoutMs(): number {
    return this.config.timeoutMs ?? 60_000;
  }

  private url(path: string): string {
    return `${this.config.baseUrl.replace(/\/$/, "")}${path}`;
  }

  private headers(): Headers {
    const headers = new Headers({ "content-type": "application/json", ...this.config.headers });
    headers.set("authorization", `Bearer ${resolveSecret(this.config)}`);
    return headers;
  }
}

export function resolveSecret(config: OpenAICompatibleProviderConfig): string {
  if (config.apiKey.kind === "stored") return config.apiKey.value;
  const value = process.env[config.apiKey.value];
  if (!value) throw new ValidationError(`Environment secret '${config.apiKey.value}' is not set`);
  return value;
}

export function safeProvider(config: OpenAICompatibleProviderConfig): SafeProviderProfile {
  return {
    ...config,
    apiKey: {
      kind: config.apiKey.kind,
      masked:
        config.apiKey.kind === "env"
          ? `env:${config.apiKey.value}`
          : config.apiKey.value.length <= 8
            ? "••••••••"
            : `${config.apiKey.value.slice(0, 3)}••••${config.apiKey.value.slice(-3)}`,
    },
  };
}

function classifyHttpError(response: Response, message?: string): ProviderError {
  const safeMessage = message || `Provider returned HTTP ${response.status}`;
  if (response.status === 429) {
    return new ProviderRateLimitError(
      safeMessage,
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }
  if (response.status === 401 || response.status === 403) {
    return new ProviderAuthenticationError(safeMessage);
  }
  return new ProviderError(
    response.status >= 500 ? "PROVIDER_SERVER_ERROR" : "PROVIDER_REQUEST_ERROR",
    safeMessage,
    response.status >= 500 || response.status === 408,
    undefined,
    response.status,
  );
}

export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function normalizeContent(
  content: string | Array<{ type: string; text?: string }> | undefined,
): string | undefined {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => part.text ?? "").join("");
  return undefined;
}
