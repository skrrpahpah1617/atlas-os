import type {
  WebSearchProvider,
  WebSearchResponse,
} from "./types";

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

export class DuckDuckGoProvider implements WebSearchProvider {
  constructor(private readonly baseUrl = "https://html.duckduckgo.com/html/") {}

  async search(
    query: string,
    options: { limit?: number; language?: string } = {},
  ): Promise<WebSearchResponse> {
    const url = new URL(this.baseUrl);
    url.searchParams.set("q", query);

    if (options.language) {
      url.searchParams.set("kl", options.language);
    }

    const response = await fetch(url, {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": "ATLAS/0.1 autonomous-research-client",
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(
        `DuckDuckGo request failed: ${response.status} ${response.statusText}`,
      );
    }

    const html = await response.text();
    const results: Array<{ title: string; url: string; snippet: string }> = [];
    const resultPattern = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

    for (const match of html.matchAll(resultPattern)) {
      const resultUrl = unwrapResultUrl(match[1]);
      const title = stripTags(match[2]);

      if (!/^https?:\/\//i.test(resultUrl) || !title) {
        continue;
      }

      results.push({
        title,
        url: resultUrl,
        snippet: "",
      });

      if (results.length >= (options.limit ?? 10)) {
        break;
      }
    }

    return {
      query,
      results,
      source: "duckduckgo",
    };
  }
}
