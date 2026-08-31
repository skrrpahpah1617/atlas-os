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

  const internalMetadataLeak = reviewAsCustomer({
    brief,
    evidence,
    analysis,
    content: "# Market report\n\nThis evidence-backed report identifies market signals and provides actionable recommendations for the business decision maker. This document is a zero-cost deterministic fallback and independent quality review remains mandatory before delivery. Source: example.com/source.",
  });
  assert.equal(internalMetadataLeak.passed, false, "internal execution metadata must block customer delivery");
  assert.ok(internalMetadataLeak.blockers.some((item) => item.category === "internal-process-leak"));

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

  const conflictingEvidence = [
    { source: "https://source-a.example/market", observation: "The market share is 10% in 2025.", relevance: "market share" },
    { source: "https://source-b.example/market", observation: "The market share is 2% in 2025.", relevance: "market share" },
  ];
  const conflicting = reviewAsCustomer({
    brief,
    evidence: conflictingEvidence,
    analysis: { ...analysis, evidenceCount: 2, evidenceReferences: [1, 2] },
    content: "# Market report\n\nThe market share is 10% in 2025. This evidence-backed report identifies market signals and provides actionable recommendations for the business decision maker. Source: source-a.example/market.",
  });
  assert.equal(conflicting.passed, false, "unreconciled conflicting evidence must block delivery");
  assert.ok(conflicting.blockers.some((item) => item.category === "conflicting-evidence"));

  const reconciled = reviewAsCustomer({
    brief,
    evidence: conflictingEvidence,
    analysis: { ...analysis, evidenceCount: 2, evidenceReferences: [1, 2] },
    content: "# Market report\n\nSources report conflicting market share estimates of 10% and 2% for 2025, so the available evidence does not establish a single reliable market-share figure. This evidence-backed report identifies market signals and provides actionable recommendations for the business decision maker. Source: source-a.example/market and source-b.example/market.",
  });
  assert.equal(reconciled.passed, true, "explicitly reconciled conflicting evidence should not be unnecessarily blocked");
  assert.ok(!reconciled.blockers.some((item) => item.category === "conflicting-evidence"));

  const agreeingEvidence = [
    { source: "https://source-a.example/market", observation: "The market share is 10% in 2025.", relevance: "market share" },
    { source: "https://source-b.example/market", observation: "The market share is 10% in 2025.", relevance: "market share" },
  ];
  const agreeing = reviewAsCustomer({
    brief,
    evidence: agreeingEvidence,
    analysis: { ...analysis, evidenceCount: 2, evidenceReferences: [1, 2] },
    content: "# Market report\n\nThe market share is 10% in 2025. This evidence-backed report identifies market signals and provides actionable recommendations for the business decision maker. Sources: source-a.example/market and source-b.example/market.",
  });
  assert.equal(agreeing.passed, true, "consistent evidence should continue to pass");

  const presentedNumericEvidence = reviewAsCustomer({
    brief,
    evidence: [
      { source: "https://source-a.example/pricing", observation: "Competitor One pricing starts at $100 per month.", relevance: "pricing" },
      { source: "https://source-b.example/pricing", observation: "Competitor Two pricing starts at $120 per month.", relevance: "pricing" },
      { source: "https://source-c.example/pricing", observation: "Competitor Three pricing starts at $140 per month.", relevance: "pricing" },
    ],
    analysis: { ...analysis, evidenceCount: 3, evidenceReferences: [1, 2, 3] },
    content: "# Market report\n\nThis evidence-backed report identifies market signals and provides actionable recommendations for the business decision maker.\n\n## Evidence\n1. **Verified observation:** Competitor One pricing starts at $100 per month. **Relevance:** pricing **Source:** https://source-a.example/pricing\n2. **Verified observation:** Competitor Two pricing starts at $120 per month. **Relevance:** pricing **Source:** https://source-b.example/pricing\n3. **Verified observation:** Competitor Three pricing starts at $140 per month. **Relevance:** pricing **Source:** https://source-c.example/pricing\n\nThe observed pricing range is $100 to $140 per month across the three cited competitors. Source: source-a.example/pricing, source-b.example/pricing, source-c.example/pricing.",
  });
  assert.equal(presentedNumericEvidence.passed, true, "presented verified numeric evidence must not be mistaken for unsupported or conflicting customer claims");

  const numericAnalysisEvidence = reviewAsCustomer({
    brief,
    evidence: [
      { source: "https://source-a.example/pricing", observation: "Competitor One pricing starts at $100 per month.", relevance: "pricing" },
      { source: "https://source-b.example/pricing", observation: "Competitor Two pricing starts at $120 per month.", relevance: "pricing" },
    ],
    analysis: {
      summary: "Verified analysis",
      findings: [
        "[Evidence 1] Competitor One pricing starts at $100 per month.",
        "[Evidence 2] Competitor Two pricing starts at $120 per month.",
      ],
      evidenceReferences: [1, 2],
      evidenceCount: 2,
    },
    content: "# Market report\n\nThis evidence-backed report identifies market signals and provides actionable recommendations for the business decision maker, while comparing competitor pricing.\n\n## Findings\n[Evidence 1] Competitor One pricing starts at $100 per month.\n[Evidence 2] Competitor Two pricing starts at $120 per month.\n\nThe observed pricing differs between the two cited competitors. Source: source-a.example/pricing and source-b.example/pricing.",
  });
  assert.equal(numericAnalysisEvidence.passed, true, "evidence-number metadata in analysis findings must not be treated as an unsupported factual number");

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
