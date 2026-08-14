import type { WebSearchProvider, WebSearchResponse } from "./types";

export interface WebSearchProviderFactory {
  name: string;
  create: () => WebSearchProvider;
}

interface ProviderState {
  failures: number;
  cooldownUntil: number;
}

const providerState = new Map<string, ProviderState>();
const COOLDOWN_BASE_MS = 5_000;
const COOLDOWN_MAX_MS = 5 * 60_000;

function getState(name: string): ProviderState {
  const state = providerState.get(name) ?? { failures: 0, cooldownUntil: 0 };
  providerState.set(name, state);
  return state;
}

function markFailure(name: string): void {
  const state = getState(name);
  state.failures += 1;
  state.cooldownUntil = Date.now() + Math.min(
    COOLDOWN_MAX_MS,
    COOLDOWN_BASE_MS * 2 ** Math.max(0, state.failures - 1),
  );
}

function markSuccess(name: string): void {
  providerState.set(name, { failures: 0, cooldownUntil: 0 });
}

function isAvailable(name: string): boolean {
  return getState(name).cooldownUntil <= Date.now();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class FallbackWebSearchProvider implements WebSearchProvider {
  constructor(private readonly factories: WebSearchProviderFactory[]) {}

  async search(
    query: string,
    options: { limit?: number; language?: string } = {},
  ): Promise<WebSearchResponse> {
    const errors: string[] = [];

    for (const factory of this.factories) {
      if (!isAvailable(factory.name)) {
        continue;
      }

      try {
        const provider = factory.create();
        const response = await provider.search(query, options);

        if (response.results.length > 0) {
          markSuccess(factory.name);
          return response;
        }

        // An available provider returning no results is not a failure, but we
        // continue so another provider can still satisfy the query.
        markSuccess(factory.name);
      } catch (error) {
        const message = errorMessage(error);
        errors.push(`${factory.name}: ${message}`);
        markFailure(factory.name);
      }
    }

    if (errors.length > 0) {
      throw new Error(
        `All web search providers failed for query ${JSON.stringify(query)}: ${errors.join(" | ")}`,
      );
    }

    return {
      query,
      results: [],
      source: "fallback",
    };
  }
}
