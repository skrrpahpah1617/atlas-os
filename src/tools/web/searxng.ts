import type {
  WebSearchProvider,
  WebSearchResponse,
} from "./types";

export class SearXNGProvider implements WebSearchProvider {
  constructor(private readonly baseUrl: string) {}

  async search(
    query: string,
    options: {
      limit?: number;
      language?: string;
    } = {},
  ): Promise<WebSearchResponse> {
    const url = new URL("/search", this.baseUrl);

    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");

    if (options.language) {
      url.searchParams.set("language", options.language);
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(
        `SearXNG request failed: ${response.status} ${response.statusText}`,
      );
    }

    const data = (await response.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
      }>;
    };

    const results = (data.results ?? [])
      .filter((result) => result.title && result.url)
      .slice(0, options.limit ?? 10)
      .map((result) => ({
        title: result.title ?? "",
        url: result.url ?? "",
        snippet: result.content ?? "",
      }));

    return {
      query,
      results,
      source: "searxng",
    };
  }
}
