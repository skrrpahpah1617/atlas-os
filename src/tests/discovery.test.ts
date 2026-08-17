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
            title: "Same business, different page",
            url: "https://www.example.com/about",
            snippet: "duplicate business domain",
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

  assert.equal(result.candidates.length, 1, "discovery must deduplicate equivalent business domains and reject malformed URLs");
  assert.equal(result.candidates[0]?.url, "https://example.com/");
  assert.equal(result.candidates[0]?.source, "test-provider");

  const supplied = await discoverCandidates(
    {
      candidates: [
        { url: "https://www.client.example/contact", title: "Client" },
        { url: "https://client.example/about", title: "Duplicate client" },
      ],
      limit: 10,
    },
    {
      async search(query) {
        return { query, source: "unused", results: [] };
      },
    },
  );

  assert.equal(supplied.candidates.length, 1, "supplied candidates must also deduplicate by business domain");
  assert.equal(supplied.candidates[0]?.url, "https://www.client.example/contact");

  console.log("ATLAS discovery tests passed");
}

runDiscoveryTests().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
