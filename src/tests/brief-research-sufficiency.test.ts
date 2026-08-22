import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";

const brief = {
  projectName: "Research Sufficiency Guard",
  objective: "Assess competitor pricing for a software buying decision",
  requirements: ["Compare competitor pricing across at least 3 independent public sources and report the observed range"],
  constraints: ["Do not invent facts or business outcomes"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market assessment",
  successCriteria: ["Pricing comparison is evidence-backed and source-traceable"],
  referenceUrls: [
    "https://example.com/source-one?utm_source=test",
    "https://EXAMPLE.com/source-one?utm_medium=test",
    "https://example.com/source-one#fragment",
  ],
};

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response("Competitor pricing starts at $100 per month.", {
  status: 200,
  headers: { "content-type": "text/html" },
});

runBriefOutcomeWorkflow(brief, new AtlasCore())
  .then(() => {
    throw new Error("Expected duplicate URL variants to block before analysis and delivery");
  })
  .catch((error: unknown) => {
    assert.match(String(error), /requires at least 3 distinct source\(s\)/i);
    console.log("brief research sufficiency normalization guard passed");
  })
  .finally(() => {
    globalThis.fetch = originalFetch;
  });
