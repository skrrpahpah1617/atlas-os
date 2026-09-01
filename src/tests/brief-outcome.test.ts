import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { agentRegistry } from "../agents";
import { createResearchAgent, researchAgent } from "../agents/research";
import { runBriefOutcomeWorkflow, canonicalSourceIdentity } from "../workflows/brief-outcome";

async function runOutcomeWorkflowTests(): Promise<void> {
  assert.equal(canonicalSourceIdentity("https://example.com/a"), "example.com");
  assert.equal(canonicalSourceIdentity("http://example.com:8080/b"), "example.com");
  assert.equal(canonicalSourceIdentity("https://www.example.com/c"), "example.com");
  assert.equal(canonicalSourceIdentity("https://research.example.com/d"), "example.com");
  assert.equal(canonicalSourceIdentity("https://pricing.example.com/e"), "example.com");
  assert.equal(canonicalSourceIdentity("https://research.example.co.uk/a"), "example.co.uk");
  assert.equal(canonicalSourceIdentity("https://www.example.co.uk/b"), "example.co.uk");
  assert.notEqual(canonicalSourceIdentity("https://example.com/a"), canonicalSourceIdentity("https://other.example/a"));

  const previousSearchUrls = process.env.ATLAS_SEARXNG_URLS;
  let failSearch = false;

  process.env.ATLAS_SEARXNG_URLS = "https://search.example.test";

  const testFetchWebPage = async (url: string) => {
    if (failSearch) throw new Error("All web search providers failed");
    return {
      url: new URL(url).toString(),
      title: "Research Source",
      text: "Services. The company offers professional services and a contact path for consultations.",
    };
  };
  const testResearchAgent = createResearchAgent(testFetchWebPage);
  agentRegistry.unregister(researchAgent.id);
  agentRegistry.register(testResearchAgent);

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
      referenceUrls: ["https://example.com/source"],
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
    await assert.rejects(
      () => runBriefOutcomeWorkflow({ ...brief, projectName: failedProjectName, referenceUrls: ["https://example.com/source"] }, atlas),
      /All web search providers failed|Brief research could not discover or receive any usable http\(s\) sources|Brief research produced no usable sources|Outcome task did not complete|Task result verification failed/,
    );
    assert.equal(atlas.getState().missions?.find((item) => item.title === failedProjectName)?.status, "failed");

    console.log("ATLAS brief outcome workflow tests passed");
  } finally {
    agentRegistry.unregister(testResearchAgent.id);
    agentRegistry.register(researchAgent);
    if (previousSearchUrls === undefined) delete process.env.ATLAS_SEARXNG_URLS; else process.env.ATLAS_SEARXNG_URLS = previousSearchUrls;
  }
}

runOutcomeWorkflowTests().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
