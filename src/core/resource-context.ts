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

export type ResourceLimits = Partial<ResourceUsage>;

const storage = new AsyncLocalStorage<{ usage: ResourceUsage; limits?: ResourceLimits }>();
const failedExecutionUsage = new WeakMap<object, ResourceUsage>();

export class ResourceBudgetExceededError extends Error {
  constructor(public readonly usage: ResourceUsage, public readonly limits: ResourceLimits) {
    const exceeded = (Object.keys(ZERO_USAGE) as Array<keyof ResourceUsage>).find((key) => usage[key] > (limits[key] ?? Number.POSITIVE_INFINITY));
    super(`ATLAS resource budget exceeded at consumption boundary: ${exceeded ?? "unknown resource"}`);
    this.name = "ResourceBudgetExceededError";
  }
}

export function runWithResourceContext<T>(operation: () => Promise<T>, limits?: ResourceLimits): Promise<T> {
  return storage.run({ usage: { ...ZERO_USAGE }, limits }, async () => {
    try {
      return await operation();
    } catch (error) {
      if (error && (typeof error === "object" || typeof error === "function")) {
        const context = storage.getStore();
        if (context) failedExecutionUsage.set(error, { ...context.usage });
      }
      throw error;
    }
  });
}

export function recordObservedResourceUsage(delta: Partial<ResourceUsage>): void {
  const context = storage.getStore();
  if (!context) return;

  const next = { ...context.usage };
  for (const key of Object.keys(ZERO_USAGE) as Array<keyof ResourceUsage>) {
    const value = delta[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) next[key] += value;
  }

  if (context.limits) {
    for (const key of Object.keys(ZERO_USAGE) as Array<keyof ResourceUsage>) {
      const limit = context.limits[key];
      if (typeof limit === "number" && Number.isFinite(limit) && next[key] > limit) {
        throw new ResourceBudgetExceededError({ ...context.usage }, context.limits);
      }
    }
  }

  context.usage = next;
}

export function getObservedResourceUsage(): ResourceUsage | undefined {
  const context = storage.getStore();
  return context ? { ...context.usage } : undefined;
}

export function getFailedExecutionResourceUsage(error: unknown): ResourceUsage | undefined {
  if (!error || (typeof error !== "object" && typeof error !== "function")) return undefined;
  const usage = failedExecutionUsage.get(error);
  return usage ? { ...usage } : undefined;
}
