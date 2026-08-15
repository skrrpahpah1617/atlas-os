export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchResponse {
  query: string;
  results: WebSearchResult[];
  source: string;
}

export interface WebSearchOptions {
  limit?: number;
  language?: string;
  timeoutMs?: number;
}

export interface WebSearchProvider {
  search(
    query: string,
    options?: WebSearchOptions,
  ): Promise<WebSearchResponse>;
}
