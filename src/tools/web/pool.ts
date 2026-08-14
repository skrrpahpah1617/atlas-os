import { searchDuckDuckGo } from "./duckduckgo";
import { searchSearXNG } from "./searxng";
import type { SearchProvider, SearchResult } from "./types";

interface ProviderState {
  failures: number;
  cooldownUntil: number;
}

const providerState = new Map<string, ProviderState>();

const COOLDOWN_BASE_MS = 5_000;
const COOLDOWN_MAX_MS = 5 * 60_000;

function getState(provider: SearchProvider): ProviderState {
  const current = providerState.get(provider.name) ?? {
    failures: 0,
    cooldownUntil: 0,
  };
  providerState.set(provider.name, current);
  return current;
}

function isRetryable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /\b(403|408|425|429|500|502|503|504)\b|timeout|temporar|rate.?limit/i.test(message);
}

function markFailure(provider: SearchProvider): void {
  const state = getState(provider);
  state.failures += 1;
  const delay = Math.min(
    COOLDOWN_MAX_MS,
    COOLDOWN_BASE_MS * 2 ** Math.max(0, state.failures - 1),
  );
  state.cooldownUntil = Date.now() + delay;
}

function markSuccess(provider: SearchProvider): void {
  const state = getState(provider);
  state.failures = 0;
  state.cooldownUntil = 0;
}

function availableProviders(providers: SearchProvider[]): SearchProvider[] {
  const now = Date.now();
  return providers.filter((provider) => getState(provider).cooldownUntil <= now);
}

export interface SearchPoolOptions {
  providers?: SearchProvider[];
  maxResults?: number;
  maxAttemptsPerProvider?: number;
}

export async function searchWithPool(
  query: string,
  options: SearchPoolOptions = {},
): Promise<SearchResult[]> {
  const providers = options.providers ?? [
    {
      name: "duckduckgo",
      search: searchDuckDuckGo,
    },
    {
      name: "searxng",
      search: searchSearXNG,
    },
  ];

  const maxResults = options.maxResults ?? 10;
  const maxAttemptsPerProvider = options.maxAttemptsPerProvider ?? 1;
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  for (const provider of availableProviders(providers)) {
    for (let attempt = 0; attempt < maxAttemptsPerProvider; attempt += 1) {
      try {
        const providerResults = await provider.search(query);
        markSuccess(provider);

        for (const result of providerResults) {
          const key = result.url.trim().toLowerCase();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          results.push(result);
          if (results.length >= maxResults) return results;
        }

        break;
      } catch (error) {
        markFailure(provider);

        // A provider returning a transient/rate-limit error should not prevent
        // the pool from trying another provider. Non-retryable errors also do
        // not abort discovery because provider failure is isolated by design.
        if (!isRetryable(error) || attempt + 1 >= maxAttemptsPerProvider) {
          break;
        }
      }
    }
  }

  return results;
}
