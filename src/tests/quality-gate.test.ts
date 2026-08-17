import assert from "node:assert/strict";
import { evaluateDeliverable } from "../core/quality-gate";
import type { AtlasProjectBrief } from "../core/brief";

const brief: AtlasProjectBrief = {
  projectName: "Acme Market Report",
  objective: "Assess the market opportunity and recommend next actions.",
  requirements: ["Provide a market opportunity assessment", "Include actionable next actions"],
  constraints: ["Use verified research only"],
  audience: "business decision makers",
  tone: "direct and professional",
  deliverableType: "market report",
  successCriteria: ["Evidence-backed", "Actionable"],
  referenceUrls: ["https://example.com/research"],
};

const analysis = {
  summary: "Verified evidence was synthesized into market findings.",
  findings: ["[Evidence 1] Market opportunity is concentrated in the target segment and supports focused next actions."],
  evidenceReferences: [1],
  evidenceCount: 1,
};

const research = {
  evidence: [
    {
      source: "https://example.com/research",
      observation: "The target market shows a clear opportunity for focused action and segment-specific positioning.",
      relevance: "Supports the market opportunity assessment.",
    },
  ],
};

const passingContent = `# Acme Market Report\n\nThe market opportunity assessment focuses on the target market and identifies a clear opportunity for segment-specific positioning. The evidence supports focused action rather than broad expansion.\n\n## Recommendations\n\nThe actionable next actions are to prioritize the strongest segment, test the positioning with decision makers, and measure response before expanding. These recommendations are evidence-backed and actionable.\n\nThe assessment is written for business decision makers in a direct and professional style. The supplied research indicates that the target market shows a clear opportunity for focused action and segment-specific positioning. The analysis therefore supports a practical, evidence-backed recommendation: focus on the strongest segment, validate the positioning, and use measured results to guide the next phase. This approach keeps the work grounded in verified evidence while giving the client clear next actions and a useful market opportunity assessment.`;

async function run(): Promise<void> {
  const passing = evaluateDeliverable({ brief, content: passingContent, research, analysis });
  assert.equal(passing.passed, true);
  assert.equal(passing.blockers.length, 0);
  assert.ok(passing.score >= 80);

  const poor = evaluateDeliverable({
    brief,
    content: "In today's fast-paced world, it's important to note that this is a game-changer. TODO: add more information.",
    research,
    analysis,
  });
  assert.equal(poor.passed, false);
  assert.ok(poor.blockers.some((item) => item.category === "requirements"));
  assert.ok(poor.blockers.some((item) => item.category === "finish"));
  assert.ok(poor.blockers.some((item) => item.category === "writing-quality"));
  assert.ok(poor.revisionInstructions.length > 0);

  const failedEvidence = evaluateDeliverable({
    brief,
    content: `${passingContent} This unrelated statement deliberately avoids the supplied market evidence and provides no traceable research connection.`,
    research: { evidence: [{ observation: "UniqueZXQ evidence phrase absent from output." }] },
    analysis,
  });
  assert.equal(failedEvidence.passed, false);
  assert.ok(failedEvidence.blockers.some((item) => item.category === "evidence"));

  console.log("ATLAS customer quality gate tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
