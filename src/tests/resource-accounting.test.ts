import assert from "node:assert/strict";
import { getObservedResourceUsage, recordObservedResourceUsage, runWithResourceContext } from "../core/resource-context";
import { recordTaskResourceUsage, ZERO_COST_MISSION_BUDGET } from "../core/economic-governor";
import type { AtlasTask, MissionBudget } from "../core/types";

const now = new Date().toISOString();

function task(): AtlasTask {
  return {
    id: crypto.randomUUID(),
    missionId: "mission-resource",
    title: "resource accounting test",
    priority: "medium",
    status: "running",
    createdAt: now,
    updatedAt: now,
    result: {
      resourceUsage: {
        modelCalls: 0,
        toolCalls: 1,
        externalRequests: 1,
        retries: 0,
        runtimeMs: 20,
        estimatedCostUsd: 0,
      },
    },
  };
}

const ZERO_BASELINE = {
  modelCalls: 0,
  toolCalls: 0,
  externalRequests: 0,
  retries: 0,
  runtimeMs: 0,
  estimatedCostUsd: 0,
};

async function run(): Promise<void> {
  const observed = await runWithResourceContext(ZERO_COST_MISSION_BUDGET, ZERO_BASELINE, async () => {
    recordObservedResourceUsage({ toolCalls: 2, externalRequests: 3 });
    await Promise.resolve();
    recordObservedResourceUsage({ externalRequests: 1 });
    return getObservedResourceUsage();
  }, "mission-resource");

  assert.deepEqual(observed, {
    modelCalls: 0,
    toolCalls: 2,
    externalRequests: 4,
    retries: 0,
    runtimeMs: 0,
    estimatedCostUsd: 0,
  });

  const measuredTask = task();
  const usage = recordTaskResourceUsage(measuredTask, 25, observed);
  assert.equal(usage.toolCalls, 2, "observed tool calls must override lower reported usage");
  assert.equal(usage.externalRequests, 4, "observed external requests must override lower reported usage");
  assert.equal(usage.runtimeMs, 25, "measured runtime must override lower reported runtime");
  assert.equal(measuredTask.cumulativeResourceUsage?.externalRequests, 4);

  const laterAttempt = recordTaskResourceUsage(measuredTask, 10, { toolCalls: 1, externalRequests: 1 });
  assert.equal(laterAttempt.toolCalls, 1, "per-attempt usage must reflect only the current attempt");
  assert.equal(laterAttempt.externalRequests, 1, "per-attempt usage must reflect only the current attempt");
  assert.equal(laterAttempt.runtimeMs, 20, "current reported runtime remains authoritative when observed runtime is lower");
  assert.equal(measuredTask.cumulativeResourceUsage?.toolCalls, 3, "cumulative usage must retain prior attempts");
  assert.equal(measuredTask.cumulativeResourceUsage?.externalRequests, 5, "cumulative usage must add the current attempt");
  assert.equal(measuredTask.cumulativeResourceUsage?.runtimeMs, 45, "cumulative runtime must add attempts rather than reuse the prior peak");

  const reportedOnlyTask = task();
  reportedOnlyTask.result = { resourceUsage: { modelCalls: 1, toolCalls: 0, externalRequests: 0, retries: 0, runtimeMs: 0, estimatedCostUsd: 0 } };
  const reportedOnly = recordTaskResourceUsage(reportedOnlyTask);
  assert.equal(reportedOnly.modelCalls, 1, "reported provider usage must be included when observation is absent");
  assert.equal(reportedOnlyTask.cumulativeResourceUsage?.modelCalls, 1, "reported provider usage must enter cumulative accounting");

  const concurrentBudget: MissionBudget = { ...ZERO_COST_MISSION_BUDGET, maxExternalRequests: 1 };
  const results = await Promise.allSettled([
    runWithResourceContext(concurrentBudget, ZERO_BASELINE, async () => {
      await Promise.resolve();
      recordObservedResourceUsage({ externalRequests: 1 });
    }, "mission-concurrent"),
    runWithResourceContext(concurrentBudget, ZERO_BASELINE, async () => {
      await Promise.resolve();
      recordObservedResourceUsage({ externalRequests: 1 });
    }, "mission-concurrent"),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1, "shared mission reservation must allow only one concurrent request at the limit");
  assert.equal(results.filter((result) => result.status === "rejected").length, 1, "shared mission reservation must reject the concurrent over-budget request");

  assert.equal(getObservedResourceUsage(), undefined, "resource observations must not leak outside a task execution context");
  console.log("ATLAS automatic resource accounting tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
