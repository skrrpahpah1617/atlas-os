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
  missionId?: string;
}

const storage = new AsyncLocalStorage<ResourceBudgetContext>();
const inFlightUsage = new Map<string, ResourceUsage>();

function addResourceUsage(left: ResourceUsage, right: Partial<ResourceUsage>): ResourceUsage {
  return {
    modelCalls: left.modelCalls + (right.modelCalls ?? 0),
    toolCalls: left.toolCalls + (right.toolCalls ?? 0),
    externalRequests: left.externalRequests + (right.externalRequests ?? 0),
    retries: left.retries + (right.retries ?? 0),
    runtimeMs: left.runtimeMs + (right.runtimeMs ?? 0),
    estimatedCostUsd: left.estimatedCostUsd + (right.estimatedCostUsd ?? 0),
  };
}

function subtractResourceUsage(left: ResourceUsage, right: ResourceUsage): ResourceUsage {
  return {
    modelCalls: Math.max(0, left.modelCalls - right.modelCalls),
    toolCalls: Math.max(0, left.toolCalls - right.toolCalls),
    externalRequests: Math.max(0, left.externalRequests - right.externalRequests),
    retries: Math.max(0, left.retries - right.retries),
    runtimeMs: Math.max(0, left.runtimeMs - right.runtimeMs),
    estimatedCostUsd: Math.max(0, left.estimatedCostUsd - right.estimatedCostUsd),
  };
}

export function runWithResourceContext<T>(
  budget: MissionBudget,
  baselineUsage: ResourceUsage,
  operation: () => Promise<T>,
  missionId?: string,
): Promise<T> {
  const context: ResourceBudgetContext = {
    budget,
    baselineUsage: { ...baselineUsage },
    usage: { ...ZERO_USAGE },
    missionId,
  };
  return storage.run(context, async () => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof Error) {
        Object.assign(error, { atlasResourceUsage: { ...context.usage } });
      }
      throw error;
    }
  });
}

export function recordObservedResourceUsage(delta: Partial<ResourceUsage>): void {
  const context = storage.getStore();
  if (!context) return;

  for (const key of Object.keys(ZERO_USAGE) as Array<keyof ResourceUsage>) {
    const value = delta[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;

    const inFlight = context.missionId ? inFlightUsage.get(context.missionId)?.[key] ?? 0 : 0;
    const projected = context.baselineUsage[key] + inFlight + value;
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
    if (context.missionId) {
      const current = inFlightUsage.get(context.missionId) ?? { ...ZERO_USAGE };
      current[key] += value;
      inFlightUsage.set(context.missionId, current);
    }
  }
}

export function getObservedResourceUsage(): ResourceUsage | undefined {
  const context = storage.getStore();
  return context ? { ...context.usage } : undefined;
}

export function getResourceUsageFromError(error: unknown): ResourceUsage | undefined {
  if (!error || typeof error !== "object") return undefined;
  const usage = (error as { atlasResourceUsage?: unknown }).atlasResourceUsage;
  if (!usage || typeof usage !== "object") return undefined;
  return { ...ZERO_USAGE, ...(usage as Partial<ResourceUsage>) };
}

export function releaseResourceReservation(): void {
  const context = storage.getStore();
  if (!context?.missionId) return;
  const current = inFlightUsage.get(context.missionId);
  if (!current) return;
  const remaining = subtractResourceUsage(current, context.usage);
  if (Object.values(remaining).every((value) => value === 0)) inFlightUsage.delete(context.missionId);
  else inFlightUsage.set(context.missionId, remaining);
}

export function addResourceUsageForReservation(usage: Partial<ResourceUsage>): void {
  const context = storage.getStore();
  if (!context?.missionId) return;
  const current = inFlightUsage.get(context.missionId) ?? { ...ZERO_USAGE };
  inFlightUsage.set(context.missionId, addResourceUsage(current, usage));
}
