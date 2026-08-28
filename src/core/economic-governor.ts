import type { AtlasMission, AtlasState, AtlasTask, MissionBudget, ResourceUsage } from "./types";

export const ZERO_COST_MISSION_BUDGET: MissionBudget = {
  maxModelCalls: 0,
  maxToolCalls: 100,
  maxExternalRequests: 50,
  maxRetries: 3,
  maxRuntimeMs: 300_000,
  maxEstimatedCostUsd: 0,
};

export interface ResourceEstimate {
  modelCalls?: number;
  toolCalls?: number;
  externalRequests?: number;
  retries?: number;
  runtimeMs?: number;
  estimatedCostUsd?: number;
}

export interface BudgetUsage {
  modelCalls: number;
  toolCalls: number;
  externalRequests: number;
  retries: number;
  runtimeMs: number;
  estimatedCostUsd: number;
}

export interface BudgetDecision {
  allowed: boolean;
  reason?: string;
  usage: BudgetUsage;
  budget: MissionBudget;
  estimate: ResourceUsage;
}

function nonNegativeFinite(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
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

function addResourceUsage(left: ResourceUsage, right: ResourceUsage): ResourceUsage {
  return {
    modelCalls: left.modelCalls + right.modelCalls,
    toolCalls: left.toolCalls + right.toolCalls,
    externalRequests: left.externalRequests + right.externalRequests,
    retries: left.retries + right.retries,
    runtimeMs: left.runtimeMs + right.runtimeMs,
    estimatedCostUsd: left.estimatedCostUsd + right.estimatedCostUsd,
  };
}

export function getMissionBudget(mission?: AtlasMission): MissionBudget {
  const budget = mission?.budget ?? ZERO_COST_MISSION_BUDGET;
  return {
    maxModelCalls: nonNegativeFinite(budget.maxModelCalls),
    maxToolCalls: nonNegativeFinite(budget.maxToolCalls),
    maxExternalRequests: nonNegativeFinite(budget.maxExternalRequests),
    maxRetries: nonNegativeFinite(budget.maxRetries),
    maxRuntimeMs: nonNegativeFinite(budget.maxRuntimeMs),
    maxEstimatedCostUsd: nonNegativeFinite(budget.maxEstimatedCostUsd),
  };
}

function getTaskBudgetResourceUsage(task: AtlasTask): ResourceUsage {
  if (task.cumulativeResourceUsage) return normalizeResourceUsage(task.cumulativeResourceUsage);
  const usage = normalizeResourceUsage(task.resourceUsage ?? task.result?.resourceUsage);
  const attempts = Math.max(1, task.attempts ?? 1);
  return {
    modelCalls: usage.modelCalls * attempts,
    toolCalls: usage.toolCalls * attempts,
    externalRequests: usage.externalRequests * attempts,
    retries: usage.retries,
    runtimeMs: usage.runtimeMs * attempts,
    estimatedCostUsd: usage.estimatedCostUsd * attempts,
  };
}

export function getBudgetUsage(state: AtlasState, missionId?: string): BudgetUsage {
  const tasks = state.tasks.filter((task) => task.missionId === missionId);
  return tasks.reduce<BudgetUsage>((total, task) => {
    const usage = getTaskBudgetResourceUsage(task);
    return {
      modelCalls: total.modelCalls + usage.modelCalls,
      toolCalls: total.toolCalls + usage.toolCalls,
      externalRequests: total.externalRequests + usage.externalRequests,
      retries: total.retries + usage.retries + Math.max(0, (task.attempts ?? 0) - 1),
      runtimeMs: total.runtimeMs + usage.runtimeMs,
      estimatedCostUsd: total.estimatedCostUsd + usage.estimatedCostUsd,
    };
  }, {
    modelCalls: 0,
    toolCalls: 0,
    externalRequests: 0,
    retries: 0,
    runtimeMs: 0,
    estimatedCostUsd: 0,
  });
}

export function getResourceEstimate(task: AtlasTask): ResourceUsage {
  const explicit = normalizeResourceUsage(task.input?.resourceEstimate);
  const allowExternalModel = task.input?.allowExternalModel === true;
  return allowExternalModel && explicit.modelCalls === 0
    ? { ...explicit, modelCalls: 1 }
    : explicit;
}

export function budgetExceeded(usage: BudgetUsage, budget: MissionBudget): string | undefined {
  const checks: Array<[string, number, number]> = [
    ["model calls", usage.modelCalls, budget.maxModelCalls],
    ["tool calls", usage.toolCalls, budget.maxToolCalls],
    ["external requests", usage.externalRequests, budget.maxExternalRequests],
    ["retries", usage.retries, budget.maxRetries],
    ["runtime", usage.runtimeMs, budget.maxRuntimeMs],
    ["estimated cost", usage.estimatedCostUsd, budget.maxEstimatedCostUsd],
  ];
  const exceeded = checks.find(([, actual, limit]) => actual > limit);
  return exceeded ? `${exceeded[0]} budget exceeded (${exceeded[1]} > ${exceeded[2]})` : undefined;
}

export function authorizeTaskStart(state: AtlasState, task: AtlasTask): BudgetDecision {
  const mission = state.missions?.find((item) => item.id === task.missionId);
  const budget = getMissionBudget(mission);
  const usage = getBudgetUsage(state, task.missionId);
  const estimate = getResourceEstimate(task);
  const projected: BudgetUsage = {
    modelCalls: usage.modelCalls + estimate.modelCalls,
    toolCalls: usage.toolCalls + estimate.toolCalls,
    externalRequests: usage.externalRequests + estimate.externalRequests,
    retries: usage.retries + estimate.retries,
    runtimeMs: usage.runtimeMs + estimate.runtimeMs,
    estimatedCostUsd: usage.estimatedCostUsd + estimate.estimatedCostUsd,
  };
  const exceeded = budgetExceeded(projected, budget);

  return exceeded
    ? {
        allowed: false,
        reason: `Economic governor blocked task: ${exceeded}.`,
        usage,
        budget,
        estimate,
      }
    : { allowed: true, usage, budget, estimate };
}

export function recordTaskResourceUsage(task: AtlasTask, measuredRuntimeMs = 0, observed?: Partial<ResourceUsage>): ResourceUsage {
  const reportedFromTask = normalizeResourceUsage(task.resourceUsage);
  const reportedFromResult = normalizeResourceUsage(task.result?.resourceUsage);
  const reported: ResourceUsage = {
    modelCalls: Math.max(reportedFromTask.modelCalls, reportedFromResult.modelCalls),
    toolCalls: Math.max(reportedFromTask.toolCalls, reportedFromResult.toolCalls),
    externalRequests: Math.max(reportedFromTask.externalRequests, reportedFromResult.externalRequests),
    retries: Math.max(reportedFromTask.retries, reportedFromResult.retries),
    runtimeMs: Math.max(reportedFromTask.runtimeMs, reportedFromResult.runtimeMs),
    estimatedCostUsd: Math.max(reportedFromTask.estimatedCostUsd, reportedFromResult.estimatedCostUsd),
  };
  const measured = normalizeResourceUsage(observed);
  const measuredRuntime = nonNegativeFinite(measuredRuntimeMs);
  const attemptUsage: ResourceUsage = {
    modelCalls: Math.max(reported.modelCalls, measured.modelCalls),
    toolCalls: Math.max(reported.toolCalls, measured.toolCalls),
    externalRequests: Math.max(reported.externalRequests, measured.externalRequests),
    retries: Math.max(reported.retries, measured.retries),
    runtimeMs: Math.max(reported.runtimeMs, measured.runtimeMs, measuredRuntime),
    estimatedCostUsd: Math.max(reported.estimatedCostUsd, measured.estimatedCostUsd),
  };
  const priorCumulative = normalizeResourceUsage(task.cumulativeResourceUsage);
  task.cumulativeResourceUsage = addResourceUsage(priorCumulative, attemptUsage);
  task.resourceUsage = attemptUsage;
  return attemptUsage;
}