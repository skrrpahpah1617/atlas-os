import assert from "node:assert/strict";
import { runQualifiedClientIntake } from "../workflows/client-intake";
import { AtlasCore } from "../core/atlas";
import { saveProspect, clearProspects } from "../prospects/store";

async function run(): Promise<void> {
  const prospectId = crypto.randomUUID();
  const previousSearchUrls = process.env.ATLAS_SEARXNG_URLS;
  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  const originalFetch = globalThis.fetch;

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
    evidence: [{
      source: "https://northstar.example",
      observation: "The company has a public contact path.",
      relevance: "Commercial outreach signal",
    }],
    discoveredAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  process.env.ATLAS_SEARXNG_URLS = "https://search.example.test";
  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";

  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url.includes("/search?")) {
      return new Response(JSON.stringify({ results: [{ url: "https://research.example.test/article" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("llm.example.test")) {
      return new Response(JSON.stringify({
        choices: [{ message: { content: "This is a substantial, client-ready deliverable grounded in the supplied research. It explains the findings clearly, applies them to the requested audience, and provides concrete recommendations without inventing unsupported facts." } }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("Research page with services, pricing, contact, and automation information.", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
  }) as typeof fetch;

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
      referenceUrls: [],
    }, atlas);

    const mission = atlas.getState().missions?.find((item) => item.id === result.missionId);
    assert.equal(result.prospectId, prospectId);
    assert.equal(result.clientCompany, "Northstar Labs");
    assert.equal(mission?.context?.prospectId, prospectId);
    assert.equal(mission?.context?.clientCompany, "Northstar Labs");
    assert.equal(mission?.status, "completed");
    assert.ok(result.deliverable.length >= 100);

    await assert.rejects(
      () => runQualifiedClientIntake(crypto.randomUUID(), {
        projectName: "Unknown Prospect Project",
        objective: "Test",
        deliverableType: "report",
        requirements: [],
        constraints: [],
        successCriteria: ["done"],
        referenceUrls: [],
      }, atlas),
      /prospect not found/,
    );

    clearProspects();
    console.log("ATLAS qualified client intake tests passed");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousSearchUrls === undefined) delete process.env.ATLAS_SEARXNG_URLS; else process.env.ATLAS_SEARXNG_URLS = previousSearchUrls;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
    clearProspects();
  }
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
