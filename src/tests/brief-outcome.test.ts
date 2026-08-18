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
  let alwaysPoor = false;
  let writerCalls = 0;

  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";
  process.env.ATLAS_SEARXNG_URLS = "https://search.example.test";

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/chat/completions")) {
      const body = JSON.parse(String(init?.body)) as { messages?: Array<{ content?: string }> };
      assert.equal(Array.isArray(body.messages), true);
      writerCalls += 1;
      const poor = "This is a draft that is too short and lacks the required evidence-backed market report details.";
      const strong = "This direct and professional market report is for business decision makers. It uses relevant public research to identify professional services and a contact path for consultations, then turns those verified findings into actionable recommendations. The report is evidence-backed because its recommendations stay within the supplied research and clearly connect to the observed professional services and consultation path. The analysis explains what the evidence means for the requested market report, avoids invented facts, and gives the intended audience practical next steps. Each recommendation is tied to the supplied research so the client can understand the reasoning, assess the evidence, and use the result in a real business decision. Source: example.com/source. The source shows a public conversion or contact path and professional services, so the recommendations remain within the verified evidence boundary.";
      const content = alwaysPoor || writerCalls === 1 ? poor : strong;
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "content-type": "application/json" } });
    }

    if (url.includes("/search?")) {
      if (failSearch) return new Response("search unavailable", { status: 503 });
      return new Response(JSON.stringify({ results: [{ title: "Research Source", url: "https://example.com/source", content: "A public research source with professional services and a contact path for consultations." }] }), { status: 200, headers: { "content-type": "application/json" } });
    }

    return new Response("<html><head><title>Research Source</title></head><body><h1>Services</h1><p>The company offers professional services and a contact path for consultations.</p></body></html>", { status: 200, headers: { "content-type": "text/html" } });
  };

  try {
    const atlas = new AtlasCore();
    await assert.rejects(() => runBriefOutcomeWorkflow({ projectName: "", objective: "", deliverableType: "report", requirements: [], constraints: [], successCriteria: ["done"], referenceUrls: [] }, atlas), /Invalid project brief:/);

    const brief = {
      projectName: "Outcome Workflow Test",
      objective: "Produce a research-backed market report",
      requirements: ["Use relevant public research"],
      constraints: ["Do not invent facts"],
      audience: "business decision makers",
      tone: "direct and professional",
      deliverableType: "market report",
      successCriteria: ["Report is evidence-backed"],
      referenceUrls: [],
    };

    const result = await runBriefOutcomeWorkflow(brief, atlas);
    assert.ok(writerCalls >= 2, "a poor first draft must trigger an automatic revision");
    assert.equal(result.qualityGate.passed, true);
    assert.equal(result.writerTask.result?.revisionAttempt, 1);
    assert.equal(result.writerTask.result?.revisedFromPrevious, true);
    assert.equal(result.deliveryTask.status, "completed");
    assert.equal(result.deliveryTask.result?.agent, "operator");
    assert.equal(atlas.getState().events.some((event) => event.type === "mission.quality_gate" && event.payload?.missionId === result.missionId), true);
    assert.equal(atlas.getState().missions?.find((mission) => mission.id === result.missionId)?.status, "completed");

    alwaysPoor = true;
    const exhaustedProjectName = "Revision Exhaustion Test";
    await assert.rejects(() => runBriefOutcomeWorkflow({ ...brief, projectName: exhaustedProjectName }, atlas), /Delivery blocked by customer quality gate after 2 revision attempt/);
    assert.equal(atlas.getState().missions?.find((mission) => mission.title === exhaustedProjectName)?.status, "failed");

    failSearch = true;
    const failedProjectName = "Outcome Workflow Failure Test";
    await assert.rejects(() => runBriefOutcomeWorkflow({ ...brief, projectName: failedProjectName }, atlas), /Brief research could not discover or receive any usable http\(s\) sources|Brief research produced no usable sources|All web search providers failed/);
    assert.equal(atlas.getState().missions?.find((mission) => mission.title === failedProjectName)?.status, "failed");

    console.log("ATLAS brief outcome workflow tests passed");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
    if (previousSearchUrls === undefined) delete process.env.ATLAS_SEARXNG_URLS; else process.env.ATLAS_SEARXNG_URLS = previousSearchUrls;
  }
}

runOutcomeWorkflowTests().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
