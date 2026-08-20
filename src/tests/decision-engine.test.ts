import assert from "node:assert/strict";
import { createFollowUpTask, hasExistingFollowUp, MAX_FOLLOW_UP_DEPTH, planFollowUp } from "../core/decision-engine";
import type { AtlasState, AtlasTask } from "../core/types";

const result = {
  qualification: {
    prospectId: "prospect-1",
    qualified: false,
    score: 50,
    criteria: { hasPotentialNeed: false, hasEvidence: true },
  },
};

function task(depth = 0): AtlasTask {
  return {
    id: `task-${depth}`,
    missionId: "mission-1",
    title: "Qualification",
    priority: "medium",
    status: "completed",
    input: { followUpDepth: depth },
    result,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function state(tasks: AtlasTask[] = []): AtlasState {
  return { status: "idle", tasks, events: [], missions: [] };
}

function run(): void {
  assert.ok(planFollowUp(result, task(0)));
  assert.ok(planFollowUp(result, task(MAX_FOLLOW_UP_DEPTH - 1)));
  assert.equal(planFollowUp(result, task(MAX_FOLLOW_UP_DEPTH)), null);

  const source = task(0);
  const plan = planFollowUp(result, source);
  assert.ok(plan);
  const followUp = createFollowUpTask(source, plan!);
  assert.equal(followUp.input?.followUpDepth, 1);
  assert.equal(followUp.input?.sourceTaskId, source.id);

  const researchPlan = planFollowUp({
    qualification: {
      prospectId: "prospect-2",
      qualified: false,
      score: 70,
      criteria: { hasPotentialNeed: false, hasEvidence: true },
    },
  }, source);
  assert.ok(researchPlan);
  assert.equal(researchPlan?.kind, "client-research");
  assert.equal(researchPlan?.assignedAgent, "client-researcher");

  assert.equal(hasExistingFollowUp(state([source, followUp]), source), true);
  assert.equal(hasExistingFollowUp(state([source, { ...followUp, status: "failed" }]), source), false);
}

run();
console.log("Decision-engine bounded follow-up tests passed.");
