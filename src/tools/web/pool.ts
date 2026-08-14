import type {
  WebSearchProvider,
  WebSearchResponse,
} from "./types";

export interface WebSearchProviderFactory {
  name: string;
  create(): WebSearchProvider;
}

interface ProviderHealth {
  unavailableUntil: number;
  failures: number;
  lastError?: string;
}

function cooldownFor(error: unknown): number {
  const message = error instanceof Error ? error.message : String(error);

  if (message.includes("429")) {
    return 60_000;
  }

  if (message.includes("403")) {
    return 5 * 60_000;
  }

  if (message.toLowerCase().includes("timeout")) {
    return 30_000;
  }

  return 15_000;
}

export class FallbackWebSearchProvider implements WebSearchProvider {
  private readonly health = new Map<string, ProviderHealth>();

  constructor(private readonly providers: WebSearchProviderFactory[]) {}

  async search(
    query: string,
    options: {
      limit?: number;
      language?: string;
    } = {},
  ): Promise<WebSearchResponse> {
    if (this.providers.length === 0) {
      throw new Error("No web search providers are configured.");
    }

    const failures: string[] = [];
    const now = Date.now();

    const available = this.providers.filter((factory) => {
      const state = this.health.get(factory.name);
      return !state || state.unavailableUntil <= now;
    });

    // If every provider is cooling down, make one controlled attempt against
    // the provider whose cooldown expires first instead of failing blindly.
    const candidates = available.length
      ? available
      : [...this.providers].sort(
          (a, b) =>
            (this.health.get(a.name)?.unavailableUntil ?? 0) -
            (this.health.get(b.name)?.unavailableUntil ?? 0),
        ).slice(0, 1);

    for (const factory of candidates) {
      try {
        const response = await factory.create().search(query, options);

        this.health.delete(factory.name);

        return {
          ...response,
          source: `${factory.name}:${response.source}`,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const previous = this.health.get(factory.name);

        this.health.set(factory.name, {
          unavailableUntil: Date.now() + cooldownFor(error),
          failures: (previous?.failures ?? 0) + 1,
          lastError: message,
        });

        failures.push(`${factory.name}: ${message}`);
      }
    }

    const healthSummary = this.providers
      .map((factory) => {
        const state = this.health.get(factory.name);
        if (!state) return `${factory.name}: healthy`;
        const retryIn = Math.max(0, state.unavailableUntil - Date.now());
        return `${factory.name}: retry in ${Math.ceil(retryIn / 1000)}s`;
      })
      .join(" | ");

    throw new Error(
      `All web search providers failed for query "${query}": ${failures.join(" | ")} [${healthSummary}]`,
    );
  }
}
