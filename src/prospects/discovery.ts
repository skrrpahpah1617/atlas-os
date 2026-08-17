import type { WebSearchProvider } from "../tools/web/types";

export interface ProspectCandidate {
  url: string;
  source?: string;
  title?: string;
  snippet?: string;
}

export interface DiscoveryRequest {
  candidates?: ProspectCandidate[];
  country?: string;
  industry?: string;
  service?: string;
  keywords?: string[];
  limit?: number;
}

export interface DiscoveryResponse {
  queries: string[];
  candidates: ProspectCandidate[];
}

export function buildDiscoveryQueries(
  request: DiscoveryRequest,
): string[] {
  const queries: string[] = [];

  const industry = request.industry?.trim();
  const country = request.country?.trim();
  const service = request.service?.trim();

  if (industry && country && service) {
    queries.push(`"${industry}" "${country}" "${service}"`);
  }

  if (industry && country) {
    queries.push(`"${industry}" "${country}" business`);
  }

  if (industry && service) {
    queries.push(`"${industry}" "${service}"`);
  }

  if (service && country) {
    queries.push(`"${service}" "${country}" business`);
  }

  if (request.keywords?.length) {
    queries.push(request.keywords.join(" "));
  }

  return [...new Set(queries)].filter(Boolean);
}

function canonicalCandidateKey(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/i.test(parsed.protocol)) return null;
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return hostname || null;
  } catch {
    return null;
  }
}

export async function discoverCandidates(
  request: DiscoveryRequest,
  provider: WebSearchProvider,
): Promise<DiscoveryResponse> {
  const queries = buildDiscoveryQueries(request);
  const candidates: ProspectCandidate[] = [
    ...(request.candidates ?? []),
  ];

  const limit = Math.max(1, request.limit ?? 10);

  for (const query of queries) {
    const response = await provider.search(query, {
      limit,
    });

    for (const result of response.results) {
      if (!result.url) {
        continue;
      }

      candidates.push({
        url: result.url,
        source: response.source,
        title: result.title,
        snippet: result.snippet,
      });
    }
  }

  const uniqueCandidates = new Map<string, ProspectCandidate>();

  for (const candidate of candidates) {
    const key = canonicalCandidateKey(candidate.url);
    if (!key || uniqueCandidates.has(key)) {
      continue;
    }

    try {
      const normalized = new URL(candidate.url).toString();
      uniqueCandidates.set(key, {
        ...candidate,
        url: normalized,
      });
    } catch {
      // Ignore malformed URLs returned by a discovery provider.
    }
  }

  return {
    queries,
    candidates: Array.from(uniqueCandidates.values()).slice(0, limit),
  };
}
