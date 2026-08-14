import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { saveProspect } from "../prospects/store";
import type { Prospect } from "../prospects/types";
import type { DiscoveryRequest } from "../prospects/discovery";
import { fetchWebPage } from "../tools/web/fetch";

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

    const candidates = request.candidates ?? [];

    if (candidates.length === 0) {
      task.result = {
        agent: "prospector",
        status: "completed",
        objective: task.title,
        prospectsFound: 0,
        prospects: [],
        summary:
          "No discovery candidates were supplied. Web discovery provider is not connected yet.",
        completedAt: new Date().toISOString(),
      };

      console.log("[prospector] No candidates supplied.");
      return;
    }

    const prospects: Prospect[] = [];

    for (const candidate of candidates) {
      try {
        console.log(`[prospector] Fetching ${candidate.url}`);

        const page = await fetchWebPage(candidate.url);

        const prospect: Prospect = {
          id: crypto.randomUUID(),

          companyName: page.title || "Unknown business",
          website: candidate.url,

          country: request.country,
          industry: request.industry,

          description: page.text.slice(0, 1000),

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

        const saved = saveProspect(prospect);

        prospects.push(saved);

        console.log(
          `[prospector] Prospect created: ${saved.companyName}`,
        );
      } catch (error) {
        console.error(
          `[prospector] Failed to process ${candidate.url}:`,
          error,
        );
      }
    }

    task.result = {
      agent: "prospector",
      status: "completed",
      objective: task.title,
      prospectsFound: prospects.length,
      prospects,
      summary: `Processed ${candidates.length} candidate URLs and created ${prospects.length} prospect records.`,
      completedAt: new Date().toISOString(),
    };

    console.log(
      `[prospector] Completed task: ${task.id} with ${prospects.length} prospects`,
    );
  },
};
