import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { saveProspect } from "../prospects/store";
import { enrichProspect } from "../prospects/enrichment";
import type { Prospect } from "../prospects/types";
import {
  discoverCandidates,
  type DiscoveryRequest,
} from "../prospects/discovery";
import { fetchWebPage } from "../tools/web/fetch";
import { SearXNGProvider } from "../tools/web/searxng";
import { DuckDuckGoProvider } from "../tools/web/duckduckgo";
import { FallbackWebSearchProvider } from "../tools/web/pool";

const DEFAULT_SEARXNG_URLS = [
  "https://searx.tiekoetter.com",
  "https://searx.oloke.xyz",
  "https://searx.thefloatinglab.world",
  "https://search.rhscz.eu",
  "https://search.2b9t.xyz",
];

export const prospectorAgent: AtlasAgent = {
  id: "prospector",
  name: "Prospector",
  description:
    "Discovers and structures potential clients and business opportunities.",
  capabilities: [
    "prospecting",
    "lead-generation",
    "client-discovery",
    "opportunity-identification",
  ],

  async run(task: AtlasTask): Promise<void> {
    console.log(`[prospector] Starting task: ${task.id}`);
    console.log(`[prospector] Objective: ${task.title}`);

    const request = (task.input ?? {}) as Partial<DiscoveryRequest>;
    let candidates = request.candidates ?? [];
    let discoveryError: string | undefined;

    if (candidates.length === 0) {
      const configuredUrls = [
        ...(process.env.ATLAS_SEARXNG_URLS?.split(",") ?? []),
        ...(process.env.ATLAS_SEARXNG_URL
          ? [process.env.ATLAS_SEARXNG_URL]
          : []),
      ]
        .map((value) => value.trim().replace(/\/$/, ""))
        .filter(Boolean);

      const searxUrls = [
        ...new Set(
          configuredUrls.length > 0
            ? configuredUrls
            : DEFAULT_SEARXNG_URLS,
        ),
      ];

      const factories = [
        {
          name: "duckduckgo",
          create: () => new DuckDuckGoProvider(),
        },
        ...searxUrls.map((baseUrl, index) => ({
          name: `searxng-${index + 1}`,
          create: () => new SearXNGProvider(baseUrl),
        })),
      ];

      console.log(
        `[prospector] Discovering candidates through ${factories.length} web search provider(s)`,
      );

      const provider = new FallbackWebSearchProvider(factories);

      try {
        const discovery = await discoverCandidates(request, provider);
        candidates = discovery.candidates;

        console.log(
          `[prospector] Discovery returned ${candidates.length} candidates from ${discovery.queries.length} queries`,
        );
      } catch (error) {
        discoveryError =
          error instanceof Error ? error.message : String(error);
        console.warn(
          `[prospector] Discovery provider unavailable: ${discoveryError}`,
        );
      }
    }

    if (candidates.length === 0) {
      task.result = {
        agent: "prospector",
        status: "completed",
        objective: task.title,
        prospectsFound: 0,
        prospects: [],
        degraded: Boolean(discoveryError),
        discoveryError,
        summary: discoveryError
          ? "Discovery could not reach any configured web search provider. No prospects were created."
          : "No discovery candidates were supplied and no discovery provider returned usable candidates.",
        completedAt: new Date().toISOString(),
      };

      console.log("[prospector] No candidates available.");
      return;
    }

    const prospects: Prospect[] = [];
    const processingErrors: string[] = [];

    for (const candidate of candidates) {
      try {
        console.log(`[prospector] Fetching ${candidate.url}`);

        const page = await fetchWebPage(candidate.url);

        const baseProspect: Prospect = {
          id: crypto.randomUUID(),
          companyName: page.title || candidate.title || "Unknown business",
          website: candidate.url,
          country: request.country,
          industry: request.industry,
          description:
            page.text.slice(0, 1000) || candidate.snippet || "",
          priority: "medium",
          status: "new",
          evidence: [
            {
              source: candidate.url,
              observation: page.text.slice(0, 500),
              relevance: "Public webpage used for initial prospect discovery.",
            },
          ],
          discoveredAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        const enriched = enrichProspect(baseProspect, page);
        const saved = saveProspect(enriched);

        prospects.push(saved);

        console.log(
          `[prospector] Prospect created: ${saved.companyName}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        processingErrors.push(`${candidate.url}: ${message}`);
        console.error(
          `[prospector] Failed to process ${candidate.url}:`,
          error,
        );
      }
    }

    const degraded = processingErrors.length > 0 || prospects.length < candidates.length;

    task.result = {
      agent: "prospector",
      status: "completed",
      objective: task.title,
      prospectsFound: prospects.length,
      prospects,
      degraded,
      processingErrors,
      summary: degraded
        ? `Processed ${candidates.length} candidate URLs but only created ${prospects.length} prospect records; verification is required before treating this mission step as successful.`
        : `Processed ${candidates.length} candidate URLs and created ${prospects.length} prospect records.`,
      completedAt: new Date().toISOString(),
    };

    console.log(
      `[prospector] Completed task: ${task.id} with ${prospects.length} prospects`,
    );
  },
};
