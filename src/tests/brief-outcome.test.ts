import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

async function runOutcomeWorkflowTests(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  const previousSearchUrls = process.env.ATLAS_SEARXNG_URLS;
  let failSearch = false;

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
              content: [
                "# Market Report",
                "",
                "## Executive assessment",
                "This report is evidence-backed and written for business decision makers. It uses relevant public research to assess the available service information without inventing facts.",
                "",
                "## Evidence and findings",
                "The public research source at https://example.com/source states that the company offers professional services and a contact path for consultations. This verified observation supports the finding that a prospective customer can identify both a service offering and a route for consultation from the public information reviewed.",
                "",
                "## Implications",
                "For a business decision maker, the evidence indicates a clear public service proposition and an observable consultation path. The conclusion is limited to what the verified source supports; the research does not establish pricing, capacity, performance, or customer outcomes that are not stated in the source.",
                "",
                "## Recommendation",
                "Use the verified public research as the basis for further qualification and client-specific diligence. Before making stronger commercial claims, obtain additional evidence from authoritative sources and document each material claim against its source.",
                "",
                "## Source boundary",
                "This report uses the relevant public research source supplied by the research stage and distinguishes verified observations from conclusions. It does not add unsupported statistics, quotations, credentials, or market claims.",
              ].join("\n"),
            },
          }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.includes("/search?")) {
      if (failSearch) {
        return new Response("search unavailable", { status: 503 });
      }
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
    const atlas = new AtlasCore();

    await assert.rejects(
      () => runBriefOutcomeWorkflow({ projectName: "", objective: "", deliverableType: "report", requirements: [], constraints: [], successCriteria: ["done"], referenceUrls: [] }, atlas),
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
    }, atlas);

    assert.equal(result.researchTask.status, "completed");
    const evidenceAdded = Number(result.researchTask.result?.evidenceAdded ?? 0);
    assert.ok(evidenceAdded >= 1, "research must produce at least one evidence item");
    assert.equal(result.researchTask.result?.sourceErrors instanceof Array, true);
    assert.equal(result.writerTask.status, "completed");
    assert.equal(result.writerTask.result?.researchEvidenceCount, evidenceAdded);
    assert.ok(result.qualityReports.length >= 1);
    assert.equal(result.qualityReports.at(-1)?.passed, true, "the final customer-quality gate must pass before delivery");
    assert.equal(result.qualityReports.at(-1)?.blockers.length, 0);
    assert.equal(result.deliveryTask.status, "completed");
    assert.equal(result.deliveryTask.result?.agent, "operator");
    const successCriteriaMet = result.deliveryTask.result?.successCriteriaMet;
    assert.equal(Array.isArray(successCriteriaMet) && successCriteriaMet.includes("customer quality verified"), true);
    assert.equal(result.artifact.qualityGate.passed, true);
    assert.equal(typeof result.artifact.content, "string");
    assert.ok(result.artifact.content.length >= 100);
    assert.equal(result.artifact.mimeType, "text/markdown");
    assert.equal(atlas.getState().missions?.find((mission) => mission.id === result.missionId)?.status, "completed");

    failSearch = true;
    const failedProjectName = "Outcome Workflow Failure Test";
    await assert.rejects(
      () => runBriefOutcomeWorkflow({
        projectName: failedProjectName,
        objective: "Research a market despite an unavailable search provider",
        requirements: ["Use public research"],
        constraints: [],
        deliverableType: "market report",
        successCriteria: ["Report is evidence-backed"],
        referenceUrls: [],
      }, atlas),
      /Brief research could not discover or receive any usable http\(s\) sources|Brief research produced no usable sources|All web search providers failed/,
      "research failures must propagate instead of producing a false success",
    );

    const failedMission = atlas.getState().missions?.find((mission) => mission.title === failedProjectName);
    assert.equal(failedMission?.status, "failed", "a failed outcome must leave its mission in a terminal failed state");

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
