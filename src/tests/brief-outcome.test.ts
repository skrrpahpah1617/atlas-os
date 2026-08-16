import assert from "node:assert/strict";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

async function runOutcomeWorkflowTests(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  const previousSearchUrls = process.env.ATLAS_SEARXNG_URLS;

  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";
  process.env.ATLAS_SEARXNG_URLS = "https://search.example.test";

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/chat/completions")) {
      const body = JSON.parse(String(init?.body)) as { messages?: Array<{ content?: string }> };
      assert.equal(Array.isArray(body.messages), true);
      return new Response(
        JSON.stringify({
          choices: [{
            message: {
              content: "This is a substantial client-ready deliverable grounded in the supplied evidence, written in a natural professional style with specific reasoning and useful detail for the intended audience.",
            },
          }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.includes("/search?")) {
      return new Response(
        JSON.stringify({
          results: [
            {
              title: "Research Source",
              url: "https://example.com/source",
              content: "A public research source with professional services and a contact path for consultations.",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    return new Response(
      "<html><head><title>Research Source</title></head><body><h1>Services</h1><p>The company offers professional services and a contact path for consultations.</p></body></html>",
      { status: 200, headers: { "content-type": "text/html" } },
    );
  };

  try {
    await assert.rejects(
      () => runBriefOutcomeWorkflow({ projectName: "", objective: "", deliverableType: "report", requirements: [], constraints: [], successCriteria: ["done"], referenceUrls: [] }),
      /Invalid project brief:/,
      "invalid briefs must be rejected before mission creation",
    );

    const result = await runBriefOutcomeWorkflow({
      projectName: "Outcome Workflow Test",
      objective: "Produce a research-backed market report",
      requirements: ["Use relevant public research"],
      constraints: ["Do not invent facts"],
      audience: "business decision makers",
      tone: "direct and professional",
      deliverableType: "market report",
      successCriteria: ["Report is evidence-backed"],
      referenceUrls: [],
    });

    assert.equal(result.researchTask.status, "completed");
    const evidenceAdded = Number(result.researchTask.result?.evidenceAdded ?? 0);
    assert.ok(evidenceAdded >= 1, "research must produce at least one evidence item");
    assert.equal(result.researchTask.result?.sourceErrors instanceof Array, true);
    assert.equal(result.writerTask.status, "completed");
    assert.equal(result.writerTask.result?.researchEvidenceCount, evidenceAdded);
    assert.equal(typeof result.deliverable, "string");
    assert.ok(result.deliverable.length >= 100);

    console.log("ATLAS brief outcome workflow tests passed");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
    if (previousSearchUrls === undefined) delete process.env.ATLAS_SEARXNG_URLS; else process.env.ATLAS_SEARXNG_URLS = previousSearchUrls;
  }
}

runOutcomeWorkflowTests().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
