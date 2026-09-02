import assert from "node:assert/strict";
import { operatorAgent } from "../agents/operator";
import { createDeliveryArtifact } from "../core/delivery";
import { evaluateDeliverable } from "../core/quality-gate";
import { reviewAsCustomer } from "../core/customer-review";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasProjectBrief } from "../core/brief";
import type { AnalysisPackage, EvidenceItem } from "../core/analysis";
import type { AtlasState, AtlasTask } from "../core/types";

const brief: AtlasProjectBrief = { projectName: "Acme Market Report", objective: "Produce a useful customer report", deliverableType: "market report", audience: "professional decision maker", requirements: [], constraints: [], successCriteria: [], referenceUrls: [] };
const content = "A substantial client-ready report body with verified findings, clear recommendations, implementation priorities, risks, evidence, and enough detail to be useful to a professional decision maker. ".repeat(2);
const evidence: EvidenceItem[] = [{ source: "https://example.com", observation: "The source provides verified findings and clear recommendations for the project." , relevance: "project" }];
const analysis: AnalysisPackage = { summary: "Evidence-backed analysis", findings: ["The source provides verified findings and clear recommendations for the project."], evidenceCount: 1, evidenceReferences: [1] };

function passingQualityGate() {
  const quality = evaluateDeliverable({ brief, content, research: { evidence }, analysis });
  const review = reviewAsCustomer({ brief, content, evidence, analysis });
  return {
    ...quality,
    passed: quality.passed && review.passed,
    blockers: [...quality.blockers, ...review.blockers.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))],
    warnings: [...quality.warnings, ...review.warnings.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))],
    revisionInstructions: [...new Set([...quality.revisionInstructions, ...review.revisionInstructions])],
    adversarialReview: review,
  };
}

function task(): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Package client deliverable", description: "Create a delivery-ready artifact.", kind: "delivery", assignedAgent: "operator", priority: "high", status: "pending",
    input: { projectName: brief.projectName, deliverableType: brief.deliverableType, content, qualityGate: passingQualityGate() },
    createdAt: now, updatedAt: now,
  };
}

function authoritativeState(): AtlasState {
  const now = new Date().toISOString();
  const writer: AtlasTask = {
    id: "writer-1", missionId: "mission-1", title: "Produce client deliverable", description: "Authoritative writer output", kind: "content-generation", assignedAgent: "writer", priority: "high", status: "completed",
    input: { brief, research: { evidence }, analysis },
    result: { agent: "writer", status: "completed", summary: "Writer completed the deliverable", content, analysisProvided: true },
    createdAt: now, updatedAt: now,
  };
  return { status: "idle", tasks: [writer], events: [] };
}

async function run(): Promise<void> {
  const state = authoritativeState();
  const valid = task();
  valid.dependsOnTaskIds = ["writer-1"];
  await operatorAgent.run(valid);
  assert.equal(verifyTaskResult(valid, state).ok, true);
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

  const bypass = task();
  if (bypass.input) delete bypass.input.qualityGate;
  await assert.rejects(() => operatorAgent.run(bypass), /quality gate did not pass/);
  const bypassResult: AtlasTask = { ...bypass, result: { agent: "operator", status: "completed", summary: "Delivery completed", artifact: { filename: "bypass.md", mimeType: "text/markdown", content: "A long enough artifact that must still be rejected without a passing quality gate.", byteLength: 81 } } };
  assert.equal(verifyTaskResult(bypassResult, state).ok, false);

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
    dependsOnTaskIds: ["writer-1"],
    result: {
      agent: "operator",
      status: "completed",
      summary: "Delivery completed",
      qualityGate: adversarialBypass.input.qualityGate,
      artifact: { filename: "blocked.md", mimeType: "text/markdown", content: "A long enough artifact that must still be rejected after adversarial review fails.", byteLength: 80 },
    },
  }, state).ok, false);

  const missing = task();
  missing.result = { agent: "operator", status: "completed", summary: "Delivery completed" };
  assert.equal(verifyTaskResult(missing, state).ok, false);

  console.log("ATLAS delivery artifact tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
