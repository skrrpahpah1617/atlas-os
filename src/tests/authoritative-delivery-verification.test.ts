import { describe, expect, it } from "vitest";
import { createDeliveryArtifact } from "../core/delivery";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasState, AtlasTask } from "../core/types";

const content = "A substantial client report covering the project objective, requirements, success criteria, evidence, recommendations, implementation priorities, risks, and next steps with enough detail for a customer decision. ".repeat(2);
const brief = {
  projectName: "Pilot project",
  objective: "Produce a useful customer report",
  deliverableType: "report",
  audience: "business leaders",
  requirements: [],
  constraints: [],
  successCriteria: [],
  referenceUrls: [],
};
const evidence = [{ source: "https://example.com", observation: "The source provides project evidence.", relevance: "project" }];
const analysis = { summary: "Evidence-backed analysis", findings: ["Finding"], evidenceCount: 1, evidenceReferences: [1] };

function baseState(writerContent = content): AtlasState {
  const writer: AtlasTask = {
    id: "writer-1",
    missionId: "mission-1",
    kind: "content-generation",
    assignedAgent: "writer",
    title: "Produce deliverable",
    priority: "high",
    status: "completed",
    input: { brief, research: { evidence }, analysis },
    result: { status: "completed", agent: "writer", content: writerContent, summary: "Writer completed the deliverable." },
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };
  return { status: "idle", tasks: [writer], events: [] };
}

function deliveryTask(overrides: Record<string, unknown> = {}): AtlasTask {
  const qualityGate = { passed: true, blockers: [], warnings: [], checks: [], revisionInstructions: [], evaluatedAt: new Date(0).toISOString(), revisionAttempt: 0, adversarialReview: { passed: true, blockers: [], warnings: [], traceability: [], revisionInstructions: [], reviewedAt: new Date(0).toISOString(), revisionAttempt: 0 } };
  return {
    id: "delivery-1",
    missionId: "mission-1",
    kind: "delivery",
    assignedAgent: "operator",
    title: "Package deliverable",
    priority: "high",
    status: "completed",
    dependsOnTaskIds: ["writer-1"],
    input: { projectName: brief.projectName, deliverableType: brief.deliverableType, content, qualityGate, successCriteria: [] },
    result: { status: "completed", agent: "operator", summary: "Delivery packaged.", qualityGate, artifact: createDeliveryArtifact(brief.projectName, brief.deliverableType, content, "task:delivery-1") },
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    ...overrides,
  };
}

describe("authoritative delivery verification", () => {
  it("rejects a forged passing quality gate even when the operator echoes it exactly", () => {
    const task = deliveryTask();
    const result = verifyTaskResult(task, baseState());
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("fresh deterministic verification");
  });

  it("rejects delivery content that is not the completed writer output", () => {
    const task = deliveryTask();
    task.input = { ...task.input, content: `${content}tampered` };
    const result = verifyTaskResult(task, baseState());
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("does not match the completed writer task output");
  });

  it("rejects a delivery task with no completed writer lineage", () => {
    const task = deliveryTask({ dependsOnTaskIds: [] });
    const result = verifyTaskResult(task, { status: "idle", tasks: [], events: [] });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("completed authoritative writer dependency");
  });
});
