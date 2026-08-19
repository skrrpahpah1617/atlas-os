import { AsyncLocalStorage } from "node:async_hooks";
import type { AtlasTask, ResourceUsage } from "./types";

const ZERO_USAGE: ResourceUsage = {
  modelCalls: 0,
  toolCalls: 0,
  externalRequests: 0,
  retries: 0,
  runtimeMs: 0,
  estimatedCostUsd: 0,
};

const storage = new AsyncLocalStorage<ResourceUsage>();

export function runWithResourceContext<T>(task: AtlasTask, operation: () => Promise<T>): Promise<T> {
  const initial = normalizeResourceUsage(task.resourceUsage);
  return storage.run(initial, operation);
}

export function recordObservedResourceUsage(delta: Partial<ResourceUsage>): void {
  const usage = storage.getStore();
  if (!usage) return;
  for (const key of Object.keys(ZERO_USAGE) as Array<keyof ResourceUsage>) {
    const value = delta[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      usage[key] += value;
    }
  }
}

export function getObservedResourceUsage(): ResourceUsage | undefined {
  const usage = storage.getStore();
  return usage ? { ...usage } : undefined;
}

export function normalizeResourceUsage(value: unknown): ResourceUsage {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    modelCalls: nonNegativeFinite(record.modelCalls),
    toolCalls: nonNegativeFinite(record.toolCalls),
    externalRequests: nonNegativeFinite(record.externalRequests),
    retries: nonNegativeFinite(record.retries),
    runtimeMs: nonNegativeFinite(record.runtimeMs),
    estimatedCostUsd: nonNegativeFinite(record.estimatedCostUsd),
  };
}

function nonNegativeFinite(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}
