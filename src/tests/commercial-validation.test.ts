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
    "https://competitor-one.test/pricing": "Competitor One pricing starts at $100 per month and offers workflow automation. Contact sales for a consultation.",
    "https://competitor-two.test/pricing": "Competitor Two pricing starts at $120 per month and offers workflow automation. Contact sales for a consultation.",
    "https://competitor-three.test/pricing": "Competitor Three pricing starts at $140 per month and offers workflow automation. Contact sales for a consultation.",
    "https://single-source.test/one": "Single publisher report one says the observed market range begins at $100 per month.",
    "https://single-source.test/two": "Single publisher report two says the observed market range reaches $120 per month.",
    "https://single-source.test/three": "Single publisher report three says the observed market range reaches $140 per month.",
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
        referenceUrls: ["https://competitor-one.test/pricing"],
      }, insufficientAtlas),
      /customer quality gate|evidence|research/i,
      "A multi-source pricing brief must not pass with one source",
    );
    const failedMission = insufficientAtlas.getState().missions?.find((mission) => mission.title === "Commercial Validation - Insufficient Research");
    assert.equal(failedMission?.status, "failed");

    const sameOriginAtlas = new AtlasCore();
    await assert.rejects(
      () => runBriefOutcomeWorkflow({
        ...briefBase,
        projectName: "Commercial Validation - Same Origin Sources",
        referenceUrls: [
          "https://single-source.test/one",
          "https://single-source.test/two",
          "https://single-source.test/three",
        ],
      }, sameOriginAtlas),
      /independent source origin/i,
      "Three URLs from one source origin must not satisfy an independent-source requirement",
    );
    const sameOriginMission = sameOriginAtlas.getState().missions?.find((mission) => mission.title === "Commercial Validation - Same Origin Sources");
    assert.equal(sameOriginMission?.status, "failed");

    const strongAtlas = new AtlasCore();
    const result = await runBriefOutcomeWorkflow({
      ...briefBase,
      projectName: "Commercial Validation - Strong Research",
      referenceUrls: Object.keys(pages).slice(0, 3),
    }, strongAtlas);
    assert.equal(result.qualityGate.passed, true);
    assert.equal(result.customerReview.passed, true);
    assert.equal(result.deliveryTask.status, "completed");
    assert.match(result.artifact.content, /competitor-one\.test\/pricing/);
    assert.match(result.artifact.content, /competitor-two\.test\/pricing/);
    assert.match(result.artifact.content, /competitor-three\.test\/pricing/);
    assert.ok(result.artifact.contentHash);
    assert.ok(result.artifact.idempotencyKey.startsWith("task:"));

    console.log("ATLAS commercial worker validation scenarios passed");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
