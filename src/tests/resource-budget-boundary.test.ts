import assert from "node:assert/strict";
import { recordObservedResourceUsage, runWithResourceContext, getObservedResourceUsage } from "../core/resource-context";
import type { MissionBudget, ResourceUsage } from "../core/types";

const budget: MissionBudget = {
  maxModelCalls: 0,
  maxToolCalls: 100,
  maxExternalRequests: 50,
  maxRetries: 3,
  maxRuntimeMs: 300_000,
  maxEstimatedCostUsd: 0,
};

const baseline: ResourceUsage = {
  modelCalls: 0,
  toolCalls: 40,
  externalRequests: 40,
  retries: 0,
  runtimeMs: 0,
  estimatedCostUsd: 0,
};

async function run(): Promise<void> {
  await runWithResourceContext(budget, baseline, async () => {
    recordObservedResourceUsage({ toolCalls: 10, externalRequests: 10 });
    assert.deepEqual(getObservedResourceUsage(), {
      modelCalls: 0,
      toolCalls: 10,
      externalRequests: 10,
      retries: 0,
      runtimeMs: 0,
      estimatedCostUsd: 0,
    });

    assert.throws(
      () => recordObservedResourceUsage({ externalRequests: 1 }),
      /externalRequests budget exceeded \(51 > 50\)/,
      "the consumption boundary must stop the 51st request before execution",
    );
  });

  console.log("ATLAS resource budget boundary tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
