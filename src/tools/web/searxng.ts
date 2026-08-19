import type {
  WebSearchProvider,
  WebSearchResponse,
} from "./types";
import { recordObservedResourceUsage } from "../../core/resource-context";

export class SearXNGProvider implements WebSearchProvider {
  constructor(
    private readonly baseUrl: string,
    private readonly userAgent = "ATLAS/0.1 (+https://github.com/skrrpahpah1617/atlas-os)",
  ) {}

  async search(
    query: string,
    options: {
      limit?: number;
      language?: string;
    } = {},
  ): Promise<WebSearchResponse> {
    recordObservedResourceUsage({ toolCalls: 1 });
    const url = new URL("/search", this.baseUrl);

    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");

    if (options.language) {
      url.searchParams.set("language", options.language);
    }

    recordObservedResourceUsage({ externalRequests: 1 });
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": this.userAgent,
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      const detail = body.slice(0, 200).replace(/\s+/g, " ").trim();

      throw new Error(
        `SearXNG request failed: ${response.status} ${response.statusText}${detail ? ` — ${detail}` : ""}`,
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
