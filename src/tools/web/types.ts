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

export interface WebSearchProvider {
  search(
    query: string,
    options?: {
      limit?: number;
      language?: string;
    },
  ): Promise<WebSearchResponse>;
}
