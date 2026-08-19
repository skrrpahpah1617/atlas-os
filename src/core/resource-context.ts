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

export function runWithResourceContext<T>(_task: AtlasTask, operation: () => Promise<T>): Promise<T> {
  return storage.run({ ...ZERO_USAGE }, operation);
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
