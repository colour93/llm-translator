import type { DomainEvent } from "./types";

export type EventListener = (event: DomainEvent) => void | Promise<void>;

export interface EventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(listener: EventListener): () => void;
}

export class InMemoryEventBus implements EventBus {
  readonly #listeners = new Set<EventListener>();

  async publish(event: DomainEvent): Promise<void> {
    await Promise.all([...this.#listeners].map(async (listener) => listener(event)));
  }

  subscribe(listener: EventListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
