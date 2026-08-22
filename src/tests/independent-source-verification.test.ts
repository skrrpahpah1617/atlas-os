import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

const brief = {
  projectName: "Independent Source Verification",
  objective: "Assess competitor pricing for a software buying decision",
  requirements: ["Compare competitor pricing across at least 3 independent public sources and report the observed range"],
  constraints: ["Do not invent facts or business outcomes"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market assessment",
  successCriteria: ["Pricing comparison is evidence-backed and source-traceable"],
  referenceUrls: [
    "https://example.com/source-one",
    "https://example.com/source-two",
    "https://example.com/source-three",
  ],
};

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  const url = String(input).split("?")[0];
  const pages: Record<string, string> = {
    "https://example.com/source-one": "Competitor One pricing starts at $100 per month.",
    "https://example.com/source-two": "Competitor Two pricing starts at $120 per month.",
    "https://example.com/source-three": "Competitor Three pricing starts at $140 per month.",
  };
  const text = pages[url];
  if (!text) return new Response("not found", { status: 404 });
  return new Response(`<html><body><p>${text}</p></body></html>`, {
    status: 200,
    headers: { "content-type": "text/html" },
  });
};

async function main(): Promise<void> {
  try {
    await runBriefOutcomeWorkflow(brief, new AtlasCore());
    throw new Error("Expected same-origin sources to fail an independent-source requirement");
  } catch (error: unknown) {
    if (/Expected same-origin sources/.test(String(error))) {
      throw error;
    }
    assert.match(String(error), /independent source domain/i);
    console.log("independent research source guard passed");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
