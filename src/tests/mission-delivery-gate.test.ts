import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { operatorAgent } from "../agents/operator";
import type { AtlasState, AtlasTask } from "../core/types";
import { clearState } from "../data/store";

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

async function run(): Promise<void> {
  clearState();
  const core = new AtlasCore();
  const mission = core.createMission("commercial delivery gate", "complete only after independently verified delivery");
  const task = core.createTask("deliver verified report", "package report", "high", {
    missionId: mission.id,
    kind: "delivery",
    assignedAgent: "operator",
    input: {
      projectName: "Gate Test",
      deliverableType: "report",
      content: "A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker.",
      qualityGate: passingQualityGate(),
    },
  });
  const claimed = core.claimTask(task.id, "delivery-gate-worker");
  assert.ok(claimed);
  await core.executeTask(claimed!, "delivery-gate-worker");
  core.updateMissionStatus(mission.id, "running");

  const state = (core as unknown as { state: AtlasState }).state;
  const checkpoint = state.checkpoints?.find((item) => item.missionId === mission.id && item.stage === "delivery_verified");
  assert.ok(checkpoint, "delivery completion must create a delivery verification checkpoint");

  const originalHash = checkpoint!.stateHash;
  checkpoint!.stateHash = "tampered-checkpoint";
  assert.throws(
    () => core.updateMissionStatus(mission.id, "completed"),
    /valid delivery verification checkpoint/,
    "tampered delivery verification must block commercial mission completion",
  );

  checkpoint!.stateHash = originalHash;
  const completed = core.updateMissionStatus(mission.id, "completed");
  assert.equal(completed?.status, "completed", "a valid delivery checkpoint should permit mission completion");

  const completedTask = state.tasks.find((item) => item.id === task.id) as AtlasTask | undefined;
  assert.equal(completedTask?.status, "completed");
  assert.equal(typeof checkpoint!.stateHash, "string");

  void operatorAgent;
  clearState();
  console.log("ATLAS mission delivery gate tests passed");
}

void run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
