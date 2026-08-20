import { delay } from "@loc/core";

interface Sample {
  at: number;
  tokens: number;
}

export class SlidingWindowRateLimiter {
  readonly #samples: Sample[] = [];

  constructor(
    private readonly requestsPerMinute?: number,
    private readonly tokensPerMinute?: number,
  ) {}

  async acquire(estimatedTokens: number, signal?: AbortSignal): Promise<void> {
    while (true) {
      this.prune();
      const requestsAllowed =
        this.requestsPerMinute === undefined || this.#samples.length < this.requestsPerMinute;
      const tokensUsed = this.#samples.reduce((total, sample) => total + sample.tokens, 0);
      const tokensAllowed =
        this.tokensPerMinute === undefined || tokensUsed + estimatedTokens <= this.tokensPerMinute;
      if (requestsAllowed && tokensAllowed) {
        this.#samples.push({ at: Date.now(), tokens: estimatedTokens });
        return;
      }
      const oldest = this.#samples[0];
      const wait = oldest ? Math.max(25, oldest.at + 60_000 - Date.now()) : 1000;
      await delay(wait, signal);
    }
  }

  private prune(): void {
    const cutoff = Date.now() - 60_000;
    while (this.#samples[0] && this.#samples[0].at <= cutoff) this.#samples.shift();
  }
}
