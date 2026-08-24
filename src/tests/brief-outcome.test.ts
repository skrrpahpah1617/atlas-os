import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

async function runOutcomeWorkflowTests(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const previousSearchUrls = process.env.ATLAS_SEARXNG_URLS;
  let failSearch = false;

  process.env.ATLAS_SEARXNG_URLS = "https://search.example.test";

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/search?")) {
      if (failSearch) return new Response("search unavailable", { status: 503 });
      return new Response(JSON.stringify({ results: [{ title: "Research Source", url: "https://example.com/source", content: "A public research source with professional services and a contact path for consultations." }] }), { status: 200, headers: { "content-type": "application/json" } });
    }

    return new Response("<html><head><title>Research Source</title></head><body><h1>Services</h1><p>The company offers professional services and a contact path for consultations.</p></body></html>", { status: 200, headers: { "content-type": "text/html" } });
  };

  try {
    await assert.rejects(() => runBriefOutcomeWorkflow({ projectName: "", objective: "", deliverableType: "report", requirements: [], constraints: [], successCriteria: ["done"], referenceUrls: [] }, new AtlasCore()), /Invalid project brief:/);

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

    const atlas = new AtlasCore();
    const result = await runBriefOutcomeWorkflow(brief, atlas);
    const mission = atlas.getState().missions?.find((item) => item.id === result.missionId);
    assert.ok(mission);
    const missionSuccessCriteria = Array.isArray(mission?.successCriteria) ? mission.successCriteria : [];
    const deliverySuccessCriteria = Array.isArray(result.deliveryTask.result?.successCriteriaMet) ? result.deliveryTask.result.successCriteriaMet : [];
    assert.equal(missionSuccessCriteria.includes("Report is evidence-backed"), true);
    assert.equal(deliverySuccessCriteria.includes("Report is evidence-backed"), true);
    assert.equal(result.writerTask.result?.generationMode, "zero-cost-deterministic");
    assert.equal(result.writerTask.result?.resourceUsage && typeof result.writerTask.result.resourceUsage === "object" ? (result.writerTask.result.resourceUsage as { modelCalls?: number }).modelCalls : undefined, 0);
    assert.equal(result.qualityGate.passed, true);
    assert.equal(result.writerTask.result?.revisionAttempt, 0);
    assert.equal(result.writerTask.result?.revisedFromPrevious, false);
    assert.equal(result.deliveryTask.status, "completed");
    assert.equal(result.deliveryTask.result?.agent, "operator");
    assert.equal(atlas.getState().events.some((event) => event.type === "mission.quality_gate" && event.payload?.missionId === result.missionId), true);
    assert.equal(mission?.status, "completed");

    failSearch = true;
    const failedProjectName = "Outcome Workflow Failure Test";
    await assert.rejects(() => runBriefOutcomeWorkflow({ ...brief, projectName: failedProjectName }, atlas), /Brief research could not discover or receive any usable http\(s\) sources|Brief research produced no usable sources|All web search providers failed/);
    assert.equal(atlas.getState().missions?.find((item) => item.title === failedProjectName)?.status, "failed");

    console.log("ATLAS brief outcome workflow tests passed");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousSearchUrls === undefined) delete process.env.ATLAS_SEARXNG_URLS; else process.env.ATLAS_SEARXNG_URLS = previousSearchUrls;
  }
}

runOutcomeWorkflowTests().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
