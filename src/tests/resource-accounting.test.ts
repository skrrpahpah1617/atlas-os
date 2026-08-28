import assert from "node:assert/strict";
import { getFailedExecutionResourceUsage, getObservedResourceUsage, recordObservedResourceUsage, runWithResourceContext } from "../core/resource-context";
import { recordTaskResourceUsage } from "../core/economic-governor";
import type { AtlasTask } from "../core/types";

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

async function run(): Promise<void> {
  const observed = await runWithResourceContext(async () => {
    recordObservedResourceUsage({ toolCalls: 2, externalRequests: 3 });
    await Promise.resolve();
    recordObservedResourceUsage({ externalRequests: 1 });
    return getObservedResourceUsage();
  });

  assert.deepEqual(observed, {
    modelCalls: 0,
    toolCalls: 2,
    externalRequests: 4,
    retries: 0,
    runtimeMs: 0,
    estimatedCostUsd: 0,
  });

  const failedError = new Error("provider failure");
  await assert.rejects(
    runWithResourceContext(async () => {
      recordObservedResourceUsage({ toolCalls: 1, externalRequests: 1 });
      throw failedError;
    }),
    failedError,
  );
  assert.deepEqual(getFailedExecutionResourceUsage(failedError), {
    modelCalls: 0,
    toolCalls: 1,
    externalRequests: 1,
    retries: 0,
    runtimeMs: 0,
    estimatedCostUsd: 0,
  }, "failed executions must preserve authoritative observed usage");

  const measuredTask = task();
  const firstUsage = recordTaskResourceUsage(measuredTask, 25, observed);
  assert.equal(firstUsage.toolCalls, 2, "observed tool calls must override lower reported usage");
  assert.equal(firstUsage.externalRequests, 4, "observed external requests must override lower reported usage");
  assert.equal(firstUsage.runtimeMs, 25, "measured runtime must override lower reported runtime");
  assert.deepEqual(measuredTask.cumulativeResourceUsage, {
    modelCalls: 0,
    toolCalls: 2,
    externalRequests: 4,
    retries: 0,
    runtimeMs: 25,
    estimatedCostUsd: 0,
  }, "first attempt must initialize the cumulative ledger from authoritative usage");

  const secondUsage = recordTaskResourceUsage(measuredTask, 10, { toolCalls: 1, externalRequests: 1 });
  assert.equal(secondUsage.toolCalls, 2, "lower later observations must not erase the attempt's observed usage");
  assert.equal(secondUsage.externalRequests, 4);
  assert.equal(secondUsage.runtimeMs, 25, "lower later runtime must not erase the attempt's measured runtime");
  assert.deepEqual(measuredTask.cumulativeResourceUsage, {
    modelCalls: 0,
    toolCalls: 4,
    externalRequests: 8,
    retries: 0,
    runtimeMs: 50,
    estimatedCostUsd: 0,
  }, "repeated attempts must accumulate rather than take a per-attempt maximum");

  assert.equal(getObservedResourceUsage(), undefined, "resource observations must not leak outside a task execution context");
  console.log("ATLAS automatic resource accounting tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
