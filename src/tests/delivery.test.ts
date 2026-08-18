import assert from "node:assert/strict";
import { operatorAgent } from "../agents/operator";
import { verifyTaskResult } from "../core/verifier";
import { evaluateDeliverable, type DeliverableQualityReport } from "../core/quality-gate";
import { renderDeliveryContent } from "../core/delivery";
import type { AtlasProjectBrief } from "../core/brief";
import type { AtlasTask } from "../core/types";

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

const research = {
  evidence: [{
    source: "https://example.com/research",
    observation: "The target market shows a clear opportunity for focused action and segment-specific positioning.",
    relevance: "Supports the market opportunity assessment.",
  }],
};

const analysis = {
  summary: "Verified evidence was synthesized into market findings.",
  findings: ["[Evidence 1] Market opportunity is concentrated in the target segment and supports focused next actions."],
  evidenceReferences: [1],
  evidenceCount: 1,
};

const content = `The market opportunity assessment focuses on the target market and identifies a clear opportunity for segment-specific positioning. The evidence supports focused action rather than broad expansion.\n\n## Recommendations\n\nThe actionable next actions are to prioritize the strongest segment, test the positioning with decision makers, and measure response before expanding. These recommendations are evidence-backed and actionable.\n\nThe assessment is written for business decision makers in a direct and professional style. The supplied research indicates that the target market shows a clear opportunity for focused action and segment-specific positioning. The analysis therefore supports a practical, evidence-backed recommendation: focus on the strongest segment, validate the positioning, and use measured results to guide the next phase. This approach keeps the work grounded in verified evidence while giving the client clear next actions and a useful market opportunity assessment.`;

const packagedContent = renderDeliveryContent("Acme Market Report", "market report", content);
const passingQualityGate: DeliverableQualityReport = evaluateDeliverable({ brief, content: packagedContent, research, analysis });

function task(includeQualityGate = true): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Package client deliverable", description: "Create a delivery-ready artifact.", kind: "delivery", assignedAgent: "operator", priority: "high", status: "pending",
    input: {
      projectName: "Acme Market Report",
      deliverableType: "market report",
      content,
      brief,
      research,
      analysis,
      ...(includeQualityGate ? { qualityGate: passingQualityGate } : {}),
    },
    createdAt: now, updatedAt: now,
  };
}

async function run(): Promise<void> {
  assert.equal(passingQualityGate.passed, true, "the deterministic fixture itself must pass the quality gate");

  const valid = task();
  await operatorAgent.run(valid);
  assert.equal(verifyTaskResult(valid).ok, true);
  const artifact = valid.result?.artifact as Record<string, unknown>;
  assert.equal(artifact.mimeType, "text/markdown");
  assert.equal(artifact.filename, "acme-market-report.md");
  assert.match(String(artifact.content), /^# Acme Market Report/m);
  assert.equal(Number(artifact.byteLength), Buffer.byteLength(String(artifact.content), "utf8"));
  assert.equal((artifact.qualityGate as Record<string, unknown>).passed, true);

  const blocked = task(false);
  await assert.rejects(() => operatorAgent.run(blocked), /quality gate/);
  assert.equal(blocked.result, undefined);

  const missing = task();
  missing.result = { agent: "operator", status: "completed", summary: "Delivery completed" };
  assert.equal(verifyTaskResult(missing).ok, false);

  const empty = task();
  empty.result = { agent: "operator", status: "completed", summary: "Artifact", artifact: { filename: "empty.md", mimeType: "text/markdown", content: "", byteLength: 0, qualityGate: passingQualityGate } };
  assert.equal(verifyTaskResult(empty).ok, false);

  const failedQuality = task();
  failedQuality.result = {
    agent: "operator",
    status: "completed",
    summary: "Artifact",
    artifact: { filename: "blocked.md", mimeType: "text/markdown", content: packagedContent, byteLength: Buffer.byteLength(packagedContent, "utf8"), qualityGate: { ...passingQualityGate, passed: false } },
  };
  assert.equal(verifyTaskResult(failedQuality).ok, false);

  const forgedQuality = task();
  forgedQuality.result = {
    agent: "operator",
    status: "completed",
    summary: "Artifact",
    artifact: {
      filename: "forged.md",
      mimeType: "text/markdown",
      content: "A deliberately generic short report that does not contain the requirements, evidence, audience context, or success criteria needed for the client outcome.",
      byteLength: Buffer.byteLength("A deliberately generic short report that does not contain the requirements, evidence, audience context, or success criteria needed for the client outcome.", "utf8"),
      qualityGate: passingQualityGate,
    },
  };
  assert.equal(verifyTaskResult(forgedQuality).ok, false, "verifier must independently reject a forged passing report");

  const mismatchedScore = task();
  mismatchedScore.result = {
    agent: "operator",
    status: "completed",
    summary: "Artifact",
    artifact: {
      filename: "mismatched-score.md",
      mimeType: "text/markdown",
      content: packagedContent,
      byteLength: Buffer.byteLength(packagedContent, "utf8"),
      qualityGate: { ...passingQualityGate, score: Math.max(80, passingQualityGate.score - 1) },
    },
  };
  assert.equal(verifyTaskResult(mismatchedScore).ok, false, "verifier must reject a report whose score disagrees with the independent evaluation");

  const corruptArtifact = task();
  corruptArtifact.result = {
    agent: "operator",
    status: "completed",
    summary: "Artifact",
    artifact: {
      filename: "corrupt.md",
      mimeType: "text/markdown",
      content: packagedContent,
      byteLength: 1,
      qualityGate: passingQualityGate,
    },
  };
  assert.equal(verifyTaskResult(corruptArtifact).ok, false);

  console.log("ATLAS delivery artifact tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
