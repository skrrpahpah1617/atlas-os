import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { agentRegistry } from "../agents";
import { createResearchAgent } from "../agents/research";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";
import type { WebPage } from "../tools/web/fetch";

const brief = {
  projectName: "Independent Source Verification",
  objective: "Assess competitor pricing for a software buying decision",
  requirements: ["Compare competitor pricing across at least 3 independent public sources and report the observed range"],
  constraints: ["Do not invent facts or business outcomes"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market assessment",
  successCriteria: ["Pricing comparison is evidence-backed and source-traceable"],
  referenceUrls: [
    "https://example.com/source-one",
    "https://example.com/source-two",
    "https://example.com/source-three",
  ],
};

const testFetchWebPage = async (url: string, _signal?: AbortSignal): Promise<WebPage> => ({
  url: new URL(url).toString(),
  title: "Research Source",
  text: "Competitor pricing source for independent-source verification.",
});

const productionResearchAgent = agentRegistry.get("researcher");
if (!productionResearchAgent) throw new Error("Production research agent is not registered");
agentRegistry.unregister("researcher");
const testResearchAgent = { ...createResearchAgent(testFetchWebPage), id: "researcher" as const };
agentRegistry.register(testResearchAgent);

async function main(): Promise<void> {
  try {
    await runBriefOutcomeWorkflow(brief, new AtlasCore(), { researchAgentId: testResearchAgent.id });
    throw new Error("Expected same-origin sources to fail an independent-source requirement");
  } catch (error: unknown) {
    if (/Expected same-origin sources/.test(String(error))) {
      throw error;
    }
    assert.match(String(error), /independent source domain/i);
    console.log("independent research source guard passed");
  } finally {
    agentRegistry.unregister("researcher");
    agentRegistry.register(productionResearchAgent);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
