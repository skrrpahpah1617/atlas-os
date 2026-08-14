import type {
  WebSearchProvider,
  WebSearchResponse,
} from "./types";

export interface WebSearchProviderFactory {
  name: string;
  create(): WebSearchProvider;
}

export class FallbackWebSearchProvider implements WebSearchProvider {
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

    for (const factory of this.providers) {
      try {
        const response = await factory.create().search(query, options);

        return {
          ...response,
          source: `${factory.name}:${response.source}`,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${factory.name}: ${message}`);
      }
    }

    throw new Error(
      `All web search providers failed for query "${query}": ${failures.join(" | ")}`,
    );
  }
}
