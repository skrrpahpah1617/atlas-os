import assert from "node:assert/strict";
import { evaluateDeliverable } from "../core/quality-gate";
import type { AtlasProjectBrief } from "../core/brief";
import type { AnalysisPackage } from "../core/analysis";

const brief: AtlasProjectBrief = {
  projectName: "Quality Gate Test",
  objective: "Produce a market report for business decision makers.",
  requirements: ["identify market signals", "provide actionable recommendations"],
  constraints: ["use public information only"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market report",
  successCriteria: ["evidence-backed", "actionable"],
  referenceUrls: ["https://example.com/source"],
};

const analysis: AnalysisPackage = {
  summary: "Verified analysis",
  findings: ["[Evidence 1] The market shows a measurable demand signal. Relevance: market signal"],
  evidenceReferences: [1],
  evidenceCount: 1,
};

const research = {
  evidence: [{ source: "https://example.com/source", observation: "The market shows a measurable demand signal.", relevance: "market signal" }],
};

async function run(): Promise<void> {
  const strong = evaluateDeliverable({
    brief,
    research,
    analysis,
    content: "# Market report\n\nThis direct and professional market report identifies meaningful market signals for business decision makers and provides actionable recommendations grounded in the evidence-backed demand signal from example.com. The analysis explains the observed market demand, distinguishes evidence from interpretation, and keeps the recommendations within the supplied public information. The recommendations are practical, specific, and tied to the observed demand signal so the intended audience can understand the reasoning and decide what to do next. This report is complete enough for a professional review, contains no invented facts or placeholders, and keeps the source boundary explicit. Evidence: example.com/source.",
  });
  assert.equal(strong.passed, true, "a complete evidence-backed deliverable should pass");

  const poor = evaluateDeliverable({
    brief,
    research,
    analysis,
    content: "As an AI language model, I cannot complete this report. TODO: insert recommendations.",
  });
  assert.equal(poor.passed, false, "a clearly poor deliverable must be blocked");
  assert.ok(poor.blockers.some((item) => item.category === "requirements"));
  assert.ok(poor.blockers.some((item) => item.category === "finish"));
  assert.ok(poor.blockers.some((item) => item.category === "writing-quality"));

  const unsupported = evaluateDeliverable({
    brief,
    research: { evidence: [] },
    analysis,
    content: "This report identifies market signals and provides actionable recommendations for business decision makers. The result is evidence-backed and professional, but the research package contains no evidence.",
  });
  assert.equal(unsupported.passed, false, "evidence-free output must be blocked even when prose looks good");
  assert.ok(unsupported.blockers.some((item) => item.category === "evidence"));

  console.log("Customer quality gate tests passed.");
}

void run().catch((error) => { console.error(error); process.exitCode = 1; });
