import assert from "node:assert/strict";
import { discoverCandidates, buildDiscoveryQueries } from "../prospects/discovery";
import type { WebSearchProvider } from "../tools/web/types";

async function runDiscoveryTests(): Promise<void> {
  assert.deepEqual(
    buildDiscoveryQueries({
      country: "United States",
      industry: "dentists",
      service: "AI automation",
      keywords: ["dentist", "automation"],
    }),
    [
      '"dentists" "United States" "AI automation"',
      '"dentists" "United States" business',
      '"dentists" "AI automation"',
      '"AI automation" "United States" business',
      "dentist automation",
    ],
    "discovery query construction must be deterministic",
  );

  const provider: WebSearchProvider = {
    async search(query) {
      return {
        query,
        source: "test-provider",
        results: [
          {
            title: "Example",
            url: "https://example.com/",
            snippet: "valid",
          },
          {
            title: "Duplicate",
            url: "https://example.com/",
            snippet: "duplicate",
          },
          {
            title: "Malformed",
            url: "not-a-url",
            snippet: "invalid",
          },
        ],
      };
    },
  };

  const result = await discoverCandidates(
    {
      industry: "dentists",
      country: "United States",
      service: "AI automation",
      limit: 10,
    },
    provider,
  );

  assert.equal(result.candidates.length, 1, "discovery must deduplicate and reject malformed URLs");
  assert.equal(result.candidates[0]?.url, "https://example.com/");
  assert.equal(result.candidates[0]?.source, "test-provider");

  console.log("ATLAS discovery tests passed");
}

runDiscoveryTests().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
