import assert from "node:assert/strict";
import { createDeliveryArtifact } from "../core/delivery";
import { evaluateDeliverable } from "../core/quality-gate";
import { reviewAsCustomer } from "../core/customer-review";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasProjectBrief } from "../core/brief";
import type { AnalysisPackage, EvidenceItem } from "../core/analysis";
import type { AtlasState, AtlasTask } from "../core/types";

const content = "A substantial client report covering the project objective, requirements, success criteria, evidence, recommendations, implementation priorities, risks, and next steps with enough detail for a customer decision. ".repeat(2);
const brief: AtlasProjectBrief = { projectName: "Pilot project", objective: "Produce a useful customer report", deliverableType: "report", audience: "business leaders", requirements: [], constraints: [], successCriteria: [], referenceUrls: [] };
const evidence: EvidenceItem[] = [{ source: "https://example.com", observation: "The source provides project evidence.", relevance: "project" }];
const analysis: AnalysisPackage = { summary: "Evidence-backed analysis", findings: ["Finding"], evidenceCount: 1, evidenceReferences: [1] };

function buildGate() {
  const quality = evaluateDeliverable({ brief, content, research: { evidence }, analysis });
  const review = reviewAsCustomer({ brief, content, evidence, analysis });
  return { ...quality, passed: quality.passed && review.passed, blockers: [...quality.blockers, ...review.blockers.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))], warnings: [...quality.warnings, ...review.warnings.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))], revisionInstructions: [...new Set([...quality.revisionInstructions, ...review.revisionInstructions])], adversarialReview: review };
}

function baseState(writerContent = content): AtlasState {
  const writer: AtlasTask = { id: "writer-1", missionId: "mission-1", kind: "content-generation", assignedAgent: "writer", title: "Produce deliverable", priority: "high", status: "completed", input: { brief, research: { evidence }, analysis }, result: { status: "completed", agent: "writer", content: writerContent, summary: "Writer completed the deliverable.", analysisProvided: true }, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() };
  return { status: "idle", tasks: [writer], events: [] };
}

function deliveryTask(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const qualityGate = buildGate();
  return { id: "delivery-1", missionId: "mission-1", kind: "delivery", assignedAgent: "operator", title: "Package deliverable", priority: "high", status: "completed", dependsOnTaskIds: ["writer-1"], input: { projectName: brief.projectName, deliverableType: brief.deliverableType, content, qualityGate, successCriteria: [] }, result: { status: "completed", agent: "operator", summary: "Delivery packaged.", qualityGate, artifact: createDeliveryArtifact(brief.projectName, brief.deliverableType, content, "task:delivery-1") }, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(), ...overrides };
}

function run(name: string, fn: () => void): void { try { fn(); console.log(`PASS ${name}`); } catch (error) { console.error(`FAIL ${name}`); throw error; } }

run("accepts a gate recomputed from completed writer lineage", () => { assert.equal(verifyTaskResult(deliveryTask(), baseState()).ok, true); });
run("rejects forged passing gate even when operator echoes it", () => { const task = deliveryTask(); const forgedGate = { ...(task.input?.qualityGate as Record<string, unknown>), passed: true, blockers: [], warnings: [], checks: [], revisionInstructions: [], adversarialReview: { passed: true } }; task.input = { ...task.input, qualityGate: forgedGate }; task.result = { ...task.result, qualityGate: forgedGate }; const result = verifyTaskResult(task, baseState()); assert.equal(result.ok, false); assert.match(result.reason ?? "", /fresh deterministic verification/); });
run("rejects delivery content not equal to completed writer output", () => { const task = deliveryTask(); task.input = { ...task.input, content: `${content}tampered` }; const result = verifyTaskResult(task, baseState()); assert.equal(result.ok, false); assert.match(result.reason ?? "", /completed writer task output/); });
run("rejects delivery without completed writer lineage", () => { const task = deliveryTask({ dependsOnTaskIds: [] }); const result = verifyTaskResult(task, { status: "idle", tasks: [], events: [] }); assert.equal(result.ok, false); assert.match(result.reason ?? "", /completed authoritative writer dependency/); });
