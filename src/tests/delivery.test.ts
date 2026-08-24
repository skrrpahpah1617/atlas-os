import assert from "node:assert/strict";
import { operatorAgent } from "../agents/operator";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";

function passingQualityGate() {
  return {
    passed: true,
    blockers: [],
    warnings: [],
    checks: [{ name: "test", passed: true, blocking: true, detail: "verified" }],
    revisionInstructions: [],
    evaluatedAt: new Date().toISOString(),
    revisionAttempt: 0,
    adversarialReview: {
      passed: true,
      blockers: [],
      warnings: [],
      traceability: [],
      revisionInstructions: [],
      reviewedAt: new Date().toISOString(),
      revisionAttempt: 0,
    },
  };
}

function task(): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Package client deliverable", description: "Create a delivery-ready artifact.", kind: "delivery", assignedAgent: "operator", priority: "high", status: "pending",
    input: { projectName: "Acme Market Report", deliverableType: "market report", content: "A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker.", qualityGate: passingQualityGate(), brief: { successCriteria: ["Report is evidence-backed"] } },
    createdAt: now, updatedAt: now,
  };
}

async function run(): Promise<void> {
  const valid = task();
  await operatorAgent.run(valid);
  assert.equal(verifyTaskResult(valid).ok, true);
  assert.equal(valid.result?.successCriteriaMet?.includes("Report is evidence-backed"), true);
  const artifact = valid.result?.artifact as Record<string, unknown>;
  assert.equal(artifact.mimeType, "text/markdown");
  assert.equal(artifact.filename, "acme-market-report.md");
  assert.match(String(artifact.content), /^# Acme Market Report/m);
  assert.ok(Number(artifact.byteLength) > 0);
  assert.equal(artifact.idempotencyKey, `task:${valid.id}`);
  assert.match(String(artifact.contentHash), /^[a-f0-9]{64}$/);

  const firstHash = String(artifact.contentHash);
  await operatorAgent.run(valid);
  const replayArtifact = valid.result?.artifact as Record<string, unknown>;
  assert.equal(replayArtifact.idempotencyKey, artifact.idempotencyKey, "replay must retain the same delivery identity");
  assert.equal(replayArtifact.contentHash, firstHash, "replay must retain the same deterministic content identity");
  assert.equal(valid.result?.successCriteriaMet?.includes("Report is evidence-backed"), true, "replay must retain client success criteria verification");

  const bypass = task();
  if (bypass.input) delete bypass.input.qualityGate;
  await assert.rejects(() => operatorAgent.run(bypass), /quality gate did not pass/);
  const bypassResult: AtlasTask = { ...bypass, result: { agent: "operator", status: "completed", summary: "Delivery completed", artifact: { filename: "bypass.md", mimeType: "text/markdown", content: "A long enough artifact that must still be rejected without a passing quality gate.", byteLength: 81 } } };
  assert.equal(verifyTaskResult(bypassResult).ok, false);

  const adversarialBypass = task();
  const passing = passingQualityGate();
  adversarialBypass.input = {
    ...adversarialBypass.input,
    qualityGate: {
      ...passing,
      adversarialReview: {
        ...passing.adversarialReview,
        passed: false,
        blockers: [{ severity: "critical", category: "unsupported-claim", message: "unsupported claim" }],
      },
    },
  };
  await assert.rejects(() => operatorAgent.run(adversarialBypass), /adversarial customer review did not pass/);
  assert.equal(verifyTaskResult({
    ...adversarialBypass,
    result: {
      agent: "operator",
      status: "completed",
      summary: "Delivery completed",
      qualityGate: adversarialBypass.input.qualityGate,
      artifact: { filename: "blocked.md", mimeType: "text/markdown", content: "A long enough artifact that must still be rejected after adversarial review fails.", byteLength: 80 },
    },
  }).ok, false);

  const missing = task();
  missing.result = { agent: "operator", status: "completed", summary: "Delivery completed" };
  assert.equal(verifyTaskResult(missing).ok, false);

  console.log("ATLAS delivery artifact tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });