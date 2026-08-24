import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

const briefBase = {
  objective: "Assess competitor pricing and positioning for a software buying decision",
  requirements: ["Compare competitor pricing across at least 3 independent public sources and report the observed range"],
  constraints: ["Do not invent facts or business outcomes"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market assessment",
  successCriteria: ["Pricing comparison is evidence-backed and source-traceable"],
};

async function run(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const pages: Record<string, string> = {
    "https://1.1.1.1/source-one": "Competitor One pricing starts at $100 per month and offers workflow automation. Contact sales for a consultation.",
    "https://8.8.8.8/source-two": "Competitor Two pricing starts at $120 per month and offers workflow automation. Contact sales for a consultation.",
    "https://9.9.9.9/source-three": "Competitor Three pricing starts at $140 per month and offers workflow automation. Contact sales for a consultation.",
  };

  globalThis.fetch = async (input) => {
    const url = String(input).split("?")[0];
    const text = pages[url];
    if (!text) return new Response("not found", { status: 404 });
    return new Response(`<html><head><title>Commercial Source</title></head><body><p>${text}</p></body></html>`, {
      status: 200,
      headers: { "content-type": "text/html" },
    });
  };

  try {
    const insufficientAtlas = new AtlasCore();
    await assert.rejects(
      () => runBriefOutcomeWorkflow({
        ...briefBase,
        projectName: "Commercial Validation - Insufficient Research",
        referenceUrls: ["https://1.1.1.1/source-one"],
      }, insufficientAtlas),
      /customer quality gate|evidence|research/i,
      "A multi-source pricing brief must not pass with one source",
    );
    const failedMission = insufficientAtlas.getState().missions?.find((mission) => mission.title === "Commercial Validation - Insufficient Research");
    assert.equal(failedMission?.status, "failed");

    const strongBrief = {
      ...briefBase,
      projectName: "Commercial Validation - Strong Research",
      referenceUrls: Object.keys(pages),
    };
    const strongAtlas = new AtlasCore();
    const result = await runBriefOutcomeWorkflow(strongBrief, strongAtlas);
    assert.equal(result.qualityGate.passed, true);
    assert.equal(result.customerReview.passed, true);
    assert.equal(result.deliveryTask.status, "completed");
    assert.match(result.artifact.content, /1\.1\.1\.1\/source-one/);
    assert.match(result.artifact.content, /8\.8\.8\.8\/source-two/);
    assert.match(result.artifact.content, /9\.9\.9\.9\/source-three/);
    assert.ok(result.artifact.contentHash);
    assert.ok(result.artifact.idempotencyKey.startsWith("task:"));

    const repeatAtlas = new AtlasCore();
    const repeatResult = await runBriefOutcomeWorkflow(strongBrief, repeatAtlas);
    assert.equal(repeatResult.qualityGate.passed, true);
    assert.equal(repeatResult.customerReview.passed, true);
    assert.equal(repeatResult.deliverable, result.deliverable, "identical verified inputs must produce identical zero-cost deterministic output");
    assert.equal(repeatResult.artifact.contentHash, result.artifact.contentHash, "identical verified inputs must produce identical delivery content hashes");

    console.log("ATLAS commercial worker validation scenarios passed");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
