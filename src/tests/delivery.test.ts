import assert from "node:assert/strict";
import { operatorAgent } from "../agents/operator";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";
import type { DeliverableQualityReport } from "../core/quality-gate";

const passingQualityGate: DeliverableQualityReport = {
  passed: true,
  score: 94,
  blockers: [],
  warnings: [],
  checks: [{ name: "brief requirement coverage", passed: true, blocking: true, detail: "All explicit requirements passed." }],
  revisionInstructions: [],
  evaluatedAt: new Date().toISOString(),
  revisionAttempt: 0,
};

function task(includeQualityGate = true): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Package client deliverable", description: "Create a delivery-ready artifact.", kind: "delivery", assignedAgent: "operator", priority: "high", status: "pending",
    input: {
      projectName: "Acme Market Report",
      deliverableType: "market report",
      content: "A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker.",
      ...(includeQualityGate ? { qualityGate: passingQualityGate } : {}),
    },
    createdAt: now, updatedAt: now,
  };
}

async function run(): Promise<void> {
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
    artifact: { filename: "blocked.md", mimeType: "text/markdown", content: "substantial content", byteLength: 18, qualityGate: { ...passingQualityGate, passed: false } },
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
      content: "A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker.",
      byteLength: Buffer.byteLength("A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker.", "utf8"),
      qualityGate: { ...passingQualityGate, checks: [] },
    },
  };
  assert.equal(verifyTaskResult(forgedQuality).ok, false);

  const corruptArtifact = task();
  corruptArtifact.result = {
    agent: "operator",
    status: "completed",
    summary: "Artifact",
    artifact: {
      filename: "corrupt.md",
      mimeType: "text/markdown",
      content: "A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker.",
      byteLength: 1,
      qualityGate: passingQualityGate,
    },
  };
  assert.equal(verifyTaskResult(corruptArtifact).ok, false);

  console.log("ATLAS delivery artifact tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
