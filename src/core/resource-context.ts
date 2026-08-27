import { AsyncLocalStorage } from "node:async_hooks";
import type { MissionBudget, ResourceUsage } from "./types";

const ZERO_USAGE: ResourceUsage = {
  modelCalls: 0,
  toolCalls: 0,
  externalRequests: 0,
  retries: 0,
  runtimeMs: 0,
  estimatedCostUsd: 0,
};

interface ResourceBudgetContext {
  baselineUsage: ResourceUsage;
  budget: MissionBudget;
  usage: ResourceUsage;
}

const storage = new AsyncLocalStorage<ResourceBudgetContext>();

export function runWithResourceContext<T>(
  budget: MissionBudget,
  baselineUsage: ResourceUsage,
  operation: () => Promise<T>,
): Promise<T> {
  return storage.run({
    budget,
    baselineUsage: { ...baselineUsage },
    usage: { ...ZERO_USAGE },
  }, operation);
}

export function recordObservedResourceUsage(delta: Partial<ResourceUsage>): void {
  const context = storage.getStore();
  if (!context) return;

  for (const key of Object.keys(ZERO_USAGE) as Array<keyof ResourceUsage>) {
    const value = delta[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;

    const projected = context.baselineUsage[key] + context.usage[key] + value;
    const limitKey = {
      modelCalls: "maxModelCalls",
      toolCalls: "maxToolCalls",
      externalRequests: "maxExternalRequests",
      retries: "maxRetries",
      runtimeMs: "maxRuntimeMs",
      estimatedCostUsd: "maxEstimatedCostUsd",
    }[key] as keyof MissionBudget;
    const limit = context.budget[limitKey];

    if (projected > limit) {
      throw new Error(`Economic governor blocked resource consumption: ${key} budget exceeded (${projected} > ${limit}).`);
    }

    context.usage[key] += value;
  }
}

export function getObservedResourceUsage(): ResourceUsage | undefined {
  const context = storage.getStore();
  return context ? { ...context.usage } : undefined;
}
