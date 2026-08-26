import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { agentRegistry } from "../agents";
import { createResearchAgent } from "../agents/research";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

const brief = {
  projectName: "Research Sufficiency Guard",
  objective: "Assess competitor pricing for a software buying decision",
  requirements: ["Compare competitor pricing across at least 3 independent public sources and report the observed range"],
  constraints: ["Do not invent facts or business outcomes"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market assessment",
  successCriteria: ["Pricing comparison is evidence-backed and source-traceable"],
  referenceUrls: ["https://example.com/source-one"],
};

const testFetchWebPage = async (url: string) => ({
  url: new URL(url).toString(),
  title: "Research Source",
  text: "Competitor pricing starts at $100 per month.",
});

const productionResearchAgent = agentRegistry.get("researcher");
if (!productionResearchAgent) throw new Error("Production research agent is not registered");
agentRegistry.unregister("researcher");
const testResearchAgent = { ...createResearchAgent(testFetchWebPage), id: "researcher" as const };
agentRegistry.register(testResearchAgent);

runBriefOutcomeWorkflow(brief, new AtlasCore(), { researchAgentId: testResearchAgent.id })
  .then(() => {
    throw new Error("Expected insufficient research to block before analysis and delivery");
  })
  .catch((error: unknown) => {
    assert.match(String(error), /requires at least 3 independent source domain\(s\)/i);
    console.log("brief research sufficiency guard passed");
  })
  .finally(() => {
    agentRegistry.unregister("researcher");
    agentRegistry.register(productionResearchAgent);
  });
