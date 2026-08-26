import assert from "node:assert/strict";
import { runQualifiedClientIntake } from "../workflows/client-intake";
import { AtlasCore } from "../core/atlas";
import { saveProspect, clearProspects } from "../prospects/store";
import { agentRegistry } from "../agents";
import { createResearchAgent } from "../agents/research";

async function run(): Promise<void> {
  const prospectId = crypto.randomUUID();
  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  const originalFetch = globalThis.fetch;
  const productionResearchAgent = agentRegistry.get("researcher");
  if (!productionResearchAgent) throw new Error("Production research agent is not registered");

  clearProspects();
  saveProspect({
    id: prospectId,
    companyName: "Northstar Labs",
    website: "https://northstar.example",
    country: "United States",
    industry: "Technology",
    priority: "high",
    status: "qualified",
    score: 92,
    evidence: [{ source: "https://northstar.example", observation: "The company has a public contact path.", relevance: "Commercial outreach signal" }],
    discoveredAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";

  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url.includes("llm.example.test")) {
      return new Response(JSON.stringify({
        choices: [{ message: { content: "This direct and professional market report is written for a business decision maker. It identifies meaningful market signals from public information, including services, pricing, contact paths, and automation signals, then turns those verified observations into actionable recommendations. The report is evidence-backed because the recommendations stay within the supplied research and distinguish observed facts from interpretation. It uses the supplied Northstar evidence and the public source at example.com/article, avoids invented facts, and explains the commercial implications clearly. The structure is complete enough for a professional decision maker to use the findings, assess the evidence, and decide practical next steps." } }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("Research page with services, pricing, contact, and automation information.", { status: 200, headers: { "content-type": "text/html" } });
  }) as typeof fetch;

  const testResearchAgent = { ...createResearchAgent(async (url) => ({
    url: new URL(url).toString(),
    title: "Northstar Test Source",
    text: "Research page with services, pricing, contact, and automation information.",
  })), id: "researcher" as const };
  agentRegistry.unregister("researcher");
  agentRegistry.register(testResearchAgent);

  try {
    const atlas = new AtlasCore();
    const result = await runQualifiedClientIntake(prospectId, {
      projectName: "Northstar Market Report",
      objective: "Assess the market opportunity for a technology services buyer.",
      requirements: ["Identify meaningful market signals"],
      constraints: ["Use public information only"],
      audience: "Business decision maker",
      tone: "direct and professional",
      deliverableType: "market report",
      successCriteria: ["Evidence-backed", "Actionable"],
      referenceUrls: ["https://example.com/article"],
    }, atlas, { researchAgentId: testResearchAgent.id });

    const mission = atlas.getState().missions?.find((item) => item.id === result.missionId);
    assert.equal(result.prospectId, prospectId);
    assert.equal(result.clientCompany, "Northstar Labs");
    assert.equal(mission?.status, "completed");
    assert.ok(result.researchTask.result?.evidenceAdded);
    assert.ok(result.deliverable.length >= 100);

    await assert.rejects(
      () => runQualifiedClientIntake(crypto.randomUUID(), {
        projectName: "Unknown Prospect Project",
        objective: "Test",
        deliverableType: "report",
        requirements: [],
        constraints: [],
        successCriteria: ["done"],
        referenceUrls: ["https://example.com/article"],
      }, atlas),
      /prospect not found/,
    );

    console.log("ATLAS qualified client intake tests passed");
  } finally {
    agentRegistry.unregister("researcher");
    agentRegistry.register(productionResearchAgent);
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
    clearProspects();
  }
}

void run().catch((error) => { console.error(error); process.exitCode = 1; });
