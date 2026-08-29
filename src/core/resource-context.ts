import { AsyncLocalStorage } from "node:async_hooks";
import type { ResourceUsage } from "./types";

const ZERO_USAGE: ResourceUsage = {
  modelCalls: 0,
  toolCalls: 0,
  externalRequests: 0,
  retries: 0,
  runtimeMs: 0,
  estimatedCostUsd: 0,
};

const storage = new AsyncLocalStorage<ResourceUsage>();
const failedExecutionUsage = new WeakMap<object, ResourceUsage>();

export function runWithResourceContext<T>(operation: () => Promise<T>): Promise<T> {
  return storage.run({ ...ZERO_USAGE }, async () => {
    try {
      return await operation();
    } catch (error) {
      if (error && (typeof error === "object" || typeof error === "function")) {
        const usage = storage.getStore();
        if (usage) failedExecutionUsage.set(error, { ...usage });
      }
      throw error;
    }
  });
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

export function getFailedExecutionResourceUsage(error: unknown): ResourceUsage | undefined {
  if (!error || (typeof error !== "object" && typeof error !== "function")) return undefined;
  const usage = failedExecutionUsage.get(error);
  return usage ? { ...usage } : undefined;
}
