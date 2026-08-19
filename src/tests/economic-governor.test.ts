import assert from "node:assert/strict";
import { authorizeTaskStart, budgetExceeded, getBudgetUsage, recordTaskResourceUsage, ZERO_COST_MISSION_BUDGET } from "../core/economic-governor";
import { classifyFailure } from "../core/failure-classifier";
import type { AtlasState, AtlasTask } from "../core/types";

const now = new Date().toISOString();
const mission = {
  id: "mission-budget",
  title: "Budget test",
  objective: "Prove zero-cost enforcement",
  constraints: [],
  successCriteria: [],
  priority: "high" as const,
  status: "running" as const,
  budget: ZERO_COST_MISSION_BUDGET,
  createdAt: now,
  updatedAt: now,
};

function task(overrides: Partial<AtlasTask> = {}): AtlasTask {
  return {
    id: crypto.randomUUID(),
    missionId: mission.id,
    title: "budget test task",
    priority: "medium",
    status: "pending",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const state: AtlasState = {
  status: "idle",
  schemaVersion: 2,
  revision: 0,
  missions: [mission],
  checkpoints: [],
  tasks: [],
  events: [],
};

async function run(): Promise<void> {
  const freeTask = task({ input: { resourceEstimate: { toolCalls: 1, externalRequests: 1, runtimeMs: 100 } } });
  assert.equal(authorizeTaskStart(state, freeTask).allowed, true, "free bounded work should be allowed");

  const paidTask = task({ input: { resourceEstimate: { modelCalls: 1, estimatedCostUsd: 0.01 } } });
  const paidDecision = authorizeTaskStart(state, paidTask);
  assert.equal(paidDecision.allowed, false, "model calls and non-zero estimated spend must be blocked under the default zero-cost budget");
  assert.match(paidDecision.reason ?? "", /model calls budget exceeded/);

  const externalModelTask = task({ input: { allowExternalModel: true } });
  const externalModelDecision = authorizeTaskStart(state, externalModelTask);
  assert.equal(externalModelDecision.allowed, false, "external model use must be explicitly budgeted and is blocked by the zero-cost default");
  assert.equal(externalModelDecision.estimate.modelCalls, 1);

  state.tasks.push({ ...freeTask, status: "completed", attempts: 1, resourceUsage: { modelCalls: 0, toolCalls: 2, externalRequests: 2, retries: 0, runtimeMs: 100, estimatedCostUsd: 0 } });
  const usage = getBudgetUsage(state, mission.id);
  assert.equal(usage.toolCalls, 2);
  assert.equal(usage.externalRequests, 2);
  assert.equal(budgetExceeded(usage, mission.budget), undefined);

  const retrying = { ...freeTask, attempts: 4, resourceUsage: { modelCalls: 0, toolCalls: 0, externalRequests: 0, retries: 0, runtimeMs: 0, estimatedCostUsd: 0 } };
  state.tasks.push(retrying);
  assert.equal(getBudgetUsage(state, mission.id).retries, 3, "attempt history must count against the retry allowance");

  const measuredRuntimeTask = task({ result: { resourceUsage: { modelCalls: 0, toolCalls: 0, externalRequests: 0, retries: 0, runtimeMs: 25, estimatedCostUsd: 0 } } });
  const measuredUsage = recordTaskResourceUsage(measuredRuntimeTask, 80);
  assert.equal(measuredUsage.runtimeMs, 80, "measured runtime must be recorded even when the agent under-reports it");
  const overReportedRuntimeTask = task({ result: { resourceUsage: { modelCalls: 0, toolCalls: 0, externalRequests: 0, retries: 0, runtimeMs: 120, estimatedCostUsd: 0 } } });
  assert.equal(recordTaskResourceUsage(overReportedRuntimeTask, 80).runtimeMs, 120, "agent-reported runtime must not be reduced by a lower measured value");

  assert.equal(classifyFailure(new Error("Economic governor blocked task: model calls budget exceeded (1 > 0)."), freeTask).class, "budget");
  assert.equal(classifyFailure(new Error("Economic governor blocked task: estimated cost budget exceeded (0.01 > 0)."), freeTask).retryable, false);
  console.log("ATLAS economic governor tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
