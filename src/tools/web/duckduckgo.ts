import type {
  WebSearchProvider,
  WebSearchResponse,
} from "./types";
import { recordObservedResourceUsage } from "../../core/resource-context";

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function unwrapResultUrl(value: string): string {
  const decoded = decodeHtml(value);

  try {
    const url = new URL(decoded, "https://html.duckduckgo.com");
    const target = url.searchParams.get("uddg");
    return target ? decodeURIComponent(target) : url.toString();
  } catch {
    return decoded;
  }
}

function parseResults(html: string, limit: number) {
  const results: Array<{ title: string; url: string; snippet: string }> = [];
  const seen = new Set<string>();
  const patterns = [
    /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
    /<a[^>]*rel="nofollow"[^>]*href="(https?:\/\/[^\"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const resultUrl = unwrapResultUrl(match[1]);
      const title = stripTags(match[2]);

      if (!/^https?:\/\//i.test(resultUrl) || !title || seen.has(resultUrl)) {
        continue;
      }

      seen.add(resultUrl);
      results.push({ title, url: resultUrl, snippet: "" });

      if (results.length >= limit) return results;
    }
  }

  return results;
}

export class DuckDuckGoProvider implements WebSearchProvider {
  constructor(private readonly baseUrl = "https://html.duckduckgo.com/html/") {}

  async search(
    query: string,
    options: { limit?: number; language?: string } = {},
  ): Promise<WebSearchResponse> {
    recordObservedResourceUsage({ toolCalls: 1 });
    const limit = options.limit ?? 10;
    const params = new URLSearchParams({ q: query });
    if (options.language) params.set("kl", options.language);

    const headers = {
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      Referer: "https://html.duckduckgo.com/",
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
    };

    const endpoints = [
      `${this.baseUrl}?${params.toString()}`,
      `https://lite.duckduckgo.com/lite/?${params.toString()}`,
    ];

    const errors: string[] = [];

    for (const endpoint of endpoints) {
      try {
        recordObservedResourceUsage({ externalRequests: 1 });
        const response = await fetch(endpoint, {
          headers,
          signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
          errors.push(`${response.status} ${response.statusText}`);
          continue;
        }

        const html = await response.text();
        const results = parseResults(html, limit);

        if (results.length > 0) {
          return { query, results, source: "duckduckgo" };
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    throw new Error(
      `DuckDuckGo returned no parseable results${errors.length ? ` (${errors.join(" | ")})` : ""}`,
    );
  }
}
