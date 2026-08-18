import assert from "node:assert/strict";
import { runQualifiedClientIntake } from "../workflows/client-intake";
import { AtlasCore } from "../core/atlas";
import { saveProspect, clearProspects } from "../prospects/store";

async function run(): Promise<void> {
  const prospectId = crypto.randomUUID();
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

  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";

  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url.includes("llm.example.test")) {
      return new Response(JSON.stringify({
        choices: [{ message: { content: [
          "# Northstar Market Report",
          "",
          "## Market opportunity assessment",
          "Northstar Labs has a public service proposition and a visible contact path. The report addresses the requirement to identify meaningful market signals using the verified public information collected for this project.",
          "",
          "## Evidence-backed findings",
          "The verified source https://northstar.example/article indicates public services, pricing information, a contact path, and automation information. These are the material market signals supported by the supplied evidence. The source does not establish customer outcomes, market share, capacity, or performance beyond what is stated publicly.",
          "",
          "## Actionable next actions",
          "The actionable next actions are to qualify the strongest service opportunity, validate the positioning with business decision makers, and gather additional authoritative evidence before making stronger commercial claims. These recommendations are evidence-backed and limited to the verified research.",
          "",
          "## Decision guidance",
          "For a business decision maker, the evidence supports further qualification rather than an unsupported conclusion about market size or demand. Keep the next stage focused on verified public information and document each material claim against its source.",
        ].join("\n") } }],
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
      referenceUrls: ["https://example.com/article"],
    }, atlas);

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
    globalThis.fetch = originalFetch;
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
