import type { WebSearchProvider, WebSearchResponse } from "./types";

export interface WebSearchProviderFactory {
  name: string;
  create: () => WebSearchProvider;
}

interface ProviderState {
  failures: number;
  cooldownUntil: number;
}

const providerState = new Map<string, ProviderState>();
const COOLDOWN_BASE_MS = 5_000;
const COOLDOWN_MAX_MS = 5 * 60_000;
const DEFAULT_TIMEOUT_MS = 15_000;

function getState(name: string): ProviderState {
  const state = providerState.get(name) ?? { failures: 0, cooldownUntil: 0 };
  providerState.set(name, state);
  return state;
}

function markFailure(name: string): void {
  const state = getState(name);
  state.failures += 1;
  state.cooldownUntil = Date.now() + Math.min(
    COOLDOWN_MAX_MS,
    COOLDOWN_BASE_MS * 2 ** Math.max(0, state.failures - 1),
  );
}

function markSuccess(name: string): void {
  providerState.set(name, { failures: 0, cooldownUntil: 0 });
}

function isAvailable(name: string): boolean {
  return getState(name).cooldownUntil <= Date.now();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeResponse(
  query: string,
  source: string,
  response: unknown,
): WebSearchResponse {
  if (!response || typeof response !== "object") {
    throw new Error("Provider returned a non-object response");
  }

  const candidate = response as Partial<WebSearchResponse>;
  if (!Array.isArray(candidate.results)) {
    throw new Error("Provider returned an invalid results collection");
  }

  const results = candidate.results.filter((result) => {
    if (!result || typeof result !== "object") return false;
    const item = result as { title?: unknown; url?: unknown; snippet?: unknown };
    return (
      typeof item.title === "string" &&
      typeof item.url === "string" &&
      typeof item.snippet === "string" &&
      item.url.length > 0
    );
  }) as WebSearchResponse["results"];

  return {
    query,
    results,
    source: typeof candidate.source === "string" && candidate.source.length > 0
      ? candidate.source
      : source,
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Provider timeout after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class FallbackWebSearchProvider implements WebSearchProvider {
  constructor(private readonly factories: WebSearchProviderFactory[]) {}

  async search(
    query: string,
    options: { limit?: number; language?: string; timeoutMs?: number } = {},
  ): Promise<WebSearchResponse> {
    const errors: string[] = [];
    const timeoutMs = Math.max(1_000, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const providerOptions = {
      limit: options.limit,
      language: options.language,
    };

    for (const factory of this.factories) {
      if (!isAvailable(factory.name)) continue;

      try {
        const provider = factory.create();
        const rawResponse = await withTimeout(
          provider.search(query, providerOptions),
          timeoutMs,
        );
        const response = normalizeResponse(query, factory.name, rawResponse);

        if (response.results.length > 0) {
          markSuccess(factory.name);
          return response;
        }

        markSuccess(factory.name);
      } catch (error) {
        const message = errorMessage(error);
        errors.push(`${factory.name}: ${message}`);
        markFailure(factory.name);
      }
    }

    if (errors.length > 0) {
      throw new Error(
        `All web search providers failed for query ${JSON.stringify(query)}: ${errors.join(" | ")}`,
      );
    }

    return {
      query,
      results: [],
      source: "fallback",
    };
  }
}
