import { createHash, randomUUID } from "node:crypto";

export const now = (): string => new Date().toISOString();
export const createId = (prefix: string): string => `${prefix}_${randomUUID().replaceAll("-", "")}`;

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
}

export const hash = (value: unknown): string =>
  createHash("sha256")
    .update(typeof value === "string" ? value : stableStringify(value))
    .digest("hex");

export const estimateTokens = (text: string): number => Math.max(1, Math.ceil(text.length / 4));

export function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(resolve, milliseconds);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}
