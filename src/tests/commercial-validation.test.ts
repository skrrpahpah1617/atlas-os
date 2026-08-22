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
    "https://competitor-one.example/source": "Competitor One pricing starts at $100 per month and offers workflow automation. Contact sales for a consultation.",
    "https://competitor-two.example/source": "Competitor Two pricing starts at $120 per month and offers workflow automation. Contact sales for a consultation.",
    "https://competitor-three.example/source": "Competitor Three pricing starts at $140 per month and offers workflow automation. Contact sales for a consultation.",
    "https://example.com/source-one": "Competitor One pricing starts at $100 per month and offers workflow automation. Contact sales for a consultation.",
    "https://example.com/source-two": "Competitor Two pricing starts at $120 per month and offers workflow automation. Contact sales for a consultation.",
    "https://example.com/source-three": "Competitor Three pricing starts at $140 per month and offers workflow automation. Contact sales for a consultation.",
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
        referenceUrls: ["https://competitor-one.example/source"],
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
        projectName: "Commercial Validation - Non-Independent Research",
        referenceUrls: ["https://example.com/source-one", "https://example.com/source-two", "https://example.com/source-three"],
      }, sameOriginAtlas),
      /independent source origin/i,
      "Three URLs from one origin must not satisfy an independent-source requirement",
    );
    const failedSameOriginMission = sameOriginAtlas.getState().missions?.find((mission) => mission.title === "Commercial Validation - Non-Independent Research");
    assert.equal(failedSameOriginMission?.status, "failed");

    const strongAtlas = new AtlasCore();
    const result = await runBriefOutcomeWorkflow({
      ...briefBase,
      projectName: "Commercial Validation - Strong Research",
      referenceUrls: ["https://competitor-one.example/source", "https://competitor-two.example/source", "https://competitor-three.example/source"],
    }, strongAtlas);
    assert.equal(result.qualityGate.passed, true);
    assert.equal(result.customerReview.passed, true);
    assert.equal(result.deliveryTask.status, "completed");
    assert.match(result.artifact.content, /competitor-one\.example\/source/);
    assert.match(result.artifact.content, /competitor-two\.example\/source/);
    assert.match(result.artifact.content, /competitor-three\.example\/source/);
    assert.ok(result.artifact.contentHash);
    assert.ok(result.artifact.idempotencyKey.startsWith("task:"));

    console.log("ATLAS commercial worker validation scenarios passed");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
