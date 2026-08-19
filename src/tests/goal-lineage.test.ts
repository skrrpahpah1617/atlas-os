import assert from "node:assert/strict";
import { createFollowUpTask, planFollowUp } from "../core/decision-engine";
import type { AtlasTask } from "../core/types";

const sourceTask: AtlasTask = {
  id: "source-task",
  missionId: "mission-1",
  title: "Qualify prospect",
  priority: "high",
  status: "completed",
  result: {
    qualification: {
      prospectId: "prospect-1",
      score: 75,
      criteria: { hasPotentialNeed: true, hasEvidence: true },
    },
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const plan = planFollowUp(sourceTask.result);
assert.ok(plan, "qualified prospect should produce a bounded follow-up plan");

const followUp = createFollowUpTask(sourceTask, plan);
assert.equal(followUp.missionId, sourceTask.missionId, "follow-up must retain mission lineage");
assert.equal(followUp.parentTaskId, sourceTask.id, "follow-up must retain parent task lineage");
assert.equal(followUp.workflowStage, "research", "research follow-up must identify its workflow stage");
assert.equal(followUp.input?.sourceTaskId, sourceTask.id, "input must retain the source task reference");
assert.equal(followUp.input?.prospectId, "prospect-1", "follow-up must retain the commercial subject reference");
console.log("ATLAS goal lineage tests passed.");
