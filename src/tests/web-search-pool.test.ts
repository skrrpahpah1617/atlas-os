import assert from "node:assert/strict";
import { FallbackWebSearchProvider } from "../tools/web/pool";
import type { WebSearchProvider } from "../tools/web/types";

function successfulProvider(url: string): WebSearchProvider {
  return {
    async search(query) {
      return {
        query,
        source: "test-provider",
        results: [{ title: "Test result", url, snippet: "valid result" }],
      };
    },
  };
}

async function run(): Promise<void> {
  const failingProvider: WebSearchProvider = {
    async search() {
      throw new Error("provider unavailable");
    },
  };

  const firstPool = new FallbackWebSearchProvider([
    { name: "shared-provider", create: () => failingProvider },
  ]);

  await assert.rejects(
    () => firstPool.search("first query", { timeoutMs: 1_000 }),
    /shared-provider: provider unavailable/,
  );

  const secondPool = new FallbackWebSearchProvider([
    { name: "shared-provider", create: () => successfulProvider("https://example.com/result") },
  ]);

  const response = await secondPool.search("second query", { timeoutMs: 1_000 });
  assert.equal(response.results.length, 1);
  assert.equal(response.results[0]?.url, "https://example.com/result");

  console.log("ATLAS web search pool isolation tests passed");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
