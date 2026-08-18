import assert from "node:assert/strict";
import type { AtlasProjectBrief } from "../core/brief";
import type { AnalysisPackage } from "../core/analysis";
import { reviewAsCustomer } from "../core/customer-review";

const brief: AtlasProjectBrief = {
  projectName: "Customer Review Test",
  objective: "Produce a market report for a business decision maker.",
  requirements: ["identify market signals", "provide actionable recommendations"],
  constraints: ["use public information only"],
  audience: "business decision maker",
  tone: "direct and professional",
  deliverableType: "market report",
  successCriteria: ["evidence-backed", "actionable"],
  referenceUrls: ["https://example.com/source"],
};

const evidence = [{
  source: "https://example.com/source",
  observation: "The market shows a measurable demand signal.",
  relevance: "market signal",
}];

const analysis: AnalysisPackage = {
  summary: "Verified analysis",
  findings: ["[Evidence 1] The market shows a measurable demand signal."],
  evidenceReferences: [1],
  evidenceCount: 1,
};

async function run(): Promise<void> {
  const strong = reviewAsCustomer({
    brief,
    evidence,
    analysis,
    content: "# Market report\n\nThis direct and professional market report identifies market signals for the business decision maker and provides actionable recommendations grounded in the evidence-backed demand signal from example.com. The analysis separates the observed demand signal from interpretation and gives practical next steps for the intended audience. Recommendations should be tested against the supplied public evidence before any commercial decision is made. Source: example.com/source.",
  });
  assert.equal(strong.passed, true, "a complete evidence-backed deliverable should pass the customer review");
  assert.equal(strong.traceability.length, 4);
  assert.ok(strong.traceability.every((item) => item.verified));

  const missingRequirement = reviewAsCustomer({
    brief,
    evidence,
    analysis,
    content: "This report discusses market signals for a business decision maker and cites example.com/source. The evidence-backed demand signal is described clearly.",
  });
  assert.equal(missingRequirement.passed, false);
  assert.ok(missingRequirement.blockers.some((item) => item.category === "missing-requirement"));

  const unsupportedClaim = reviewAsCustomer({
    brief,
    evidence,
    analysis,
    content: "The market shows a measurable demand signal and the market grew 900% last year. This evidence-backed report provides actionable recommendations for the business decision maker. Source: example.com/source.",
  });
  assert.equal(unsupportedClaim.passed, false, "unsupported material claims must be blocked");
  assert.ok(unsupportedClaim.blockers.some((item) => item.category === "unsupported-claim"));

  const generic = reviewAsCustomer({
    brief,
    evidence,
    analysis,
    content: "As an AI language model, I cannot complete the requested work. Hope this helps.",
  });
  assert.equal(generic.passed, false);
  assert.ok(generic.blockers.some((item) => item.category === "customer-rejection"));

  console.log("Adversarial customer review tests passed.");
}

void run().catch((error) => { console.error(error); process.exitCode = 1; });
