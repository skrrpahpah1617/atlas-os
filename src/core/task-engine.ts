import type { AtlasState, AtlasTask } from "./types";
import { routeTask } from "./router";
import { agentRegistry } from "../agents";
import { logger } from "../lib/logger";
import { createFollowUpTask, hasExistingFollowUp, planFollowUp } from "./decision-engine";
import { verifyTaskResult } from "./verifier";
import { classifyFailure } from "./failure-classifier";
import { createMissionCheckpoint } from "./checkpoints";
import { authorizeTaskStart, budgetExceeded, getBudgetUsage, getMissionBudget, recordTaskResourceUsage } from "./economic-governor";
import { getFailedExecutionResourceUsage, getObservedResourceUsage, runWithResourceContext } from "./resource-context";
import { assertAgentCanExecuteTask } from "./agent-governance";
import { ATLAS_CONFIG } from "./config";

export interface TaskEngineOptions {
  taskTimeoutMs?: number;
  onRecoveryPersist?: () => void;
}
const CANCELLATION_GRACE_MS = 1_000;

export class TaskEngine {
  private readonly taskTimeoutMs: number;
  private readonly onRecoveryPersist?: () => void;
  constructor(private state: AtlasState, options: TaskEngineOptions = {}) {
    this.taskTimeoutMs = Math.max(1, options.taskTimeoutMs ?? ATLAS_CONFIG.limits.defaultTaskTimeoutMs);
    this.onRecoveryPersist = options.onRecoveryPersist;
    this.recoverInterruptedTasks();
  }

  private recoverInterruptedTasks(): void {
    const now = Date.now();
    let recovered = false;
    for (const task of this.state.tasks) {
      if (task.status !== "running") continue;
      const expiry = task.leaseExpiresAt ? Date.parse(task.leaseExpiresAt) : 0;
      if (expiry > now) continue;
      task.status = "pending";
      task.nextAttemptAt = new Date(now).toISOString();
      task.leaseOwner = undefined;
      task.leaseToken = undefined;
      task.leaseExpiresAt = undefined;
      task.failureClass = "transient";
      task.recoveryAction = "retry";
      task.lastError = "Recovered interrupted task after worker restart or expired lease.";
      task.updatedAt = new Date(now).toISOString();
      recovered = true;
      this.state.events.push({ id: crypto.randomUUID(), type: "task.recovered", timestamp: new Date(now).toISOString(), payload: { taskId: task.id, reason: task.lastError } });
    }
    if (this.state.events.length > ATLAS_CONFIG.limits.maxEvents) this.state.events.splice(0, this.state.events.length - ATLAS_CONFIG.limits.maxEvents);
    if (recovered) this.onRecoveryPersist?.();
  }

  async execute(task: AtlasTask): Promise<void> {
    if (task.status !== "pending") throw new Error(`Task is not executable from status: ${task.status}`);
    const now = Date.now();
    if (task.nextAttemptAt && Date.parse(task.nextAttemptAt) > now) throw new Error(`Task is waiting for retry until ${task.nextAttemptAt}`);

    const budgetDecision = authorizeTaskStart(this.state, task);
    if (!budgetDecision.allowed) {
      task.failureClass = "budget";
      task.recoveryAction = "block";
      task.lastError = budgetDecision.reason;
      task.status = "failed";
      task.nextAttemptAt = undefined;
      task.updatedAt = new Date().toISOString();
      this.emit("task.budget_blocked", {
        taskId: task.id,
        missionId: task.missionId,
        reason: budgetDecision.reason,
        usage: budgetDecision.usage,
        estimate: budgetDecision.estimate,
        budget: budgetDecision.budget,
      });
      return;
    }

    task.status = "running";
    task.updatedAt = new Date().toISOString();
    task.attempts = (task.attempts ?? 0) + 1;
    task.maxAttempts = Math.max(1, task.maxAttempts ?? ATLAS_CONFIG.limits.defaultMaxTaskAttempts);
    task.nextAttemptAt = undefined;
    task.failureClass = undefined;
    task.recoveryAction = undefined;
    task.lastError = undefined;
    task.resourceUsage = undefined;
    task.result = undefined;
    this.state.status = "running";
    logger.info("Task started", { taskId: task.id, title: task.title, attempt: task.attempts, maxAttempts: task.maxAttempts });

    let executionStartedAt = Date.now();
    let attemptUsageRecorded = false;
    try {
      const agentId = task.assignedAgent ?? routeTask(task);
      task.assignedAgent = agentId;
      this.emit("task.routed", { taskId: task.id, agentId });
      const agent = agentRegistry.get(agentId);
      if (!agent) throw new Error(`No agent registered for route: ${agentId}`);
      assertAgentCanExecuteTask(agent, task.kind, task);
      this.emit("agent.started", { taskId: task.id, agentId });
      const controller = new AbortController();
      const executionTask = structuredClone(task);
      executionStartedAt = Date.now();
      const remainingBudget = {
        modelCalls: Math.max(0, budgetDecision.budget.maxModelCalls - budgetDecision.usage.modelCalls),
        toolCalls: Math.max(0, budgetDecision.budget.maxToolCalls - budgetDecision.usage.toolCalls),
        externalRequests: Math.max(0, budgetDecision.budget.maxExternalRequests - budgetDecision.usage.externalRequests),
        runtimeMs: Math.max(0, budgetDecision.budget.maxRuntimeMs - budgetDecision.usage.runtimeMs),
        estimatedCostUsd: Math.max(0, budgetDecision.budget.maxEstimatedCostUsd - budgetDecision.usage.estimatedCostUsd),
      };
      const remainingRuntimeMs = Math.min(this.taskTimeoutMs, remainingBudget.runtimeMs || this.taskTimeoutMs);
      const observed = await runWithResourceContext(async () => {
        await this.withTimeout(agent.run(executionTask, controller.signal), remainingRuntimeMs, `Agent ${agentId} timed out after ${remainingRuntimeMs}ms`, () => controller.abort());
        return getObservedResourceUsage();
      }, remainingBudget);

      const executionRuntimeMs = Math.max(0, Date.now() - executionStartedAt);
      if (task.leaseToken && executionTask.leaseToken !== task.leaseToken) {
        throw new Error(`Task execution result fencing token mismatch: ${task.id}`);
      }
      task.result = executionTask.result;
      recordTaskResourceUsage(task, executionRuntimeMs, observed);
      attemptUsageRecorded = true;
      const mission = this.state.missions?.find((item) => item.id === task.missionId);
      const actualUsage = getBudgetUsage(this.state, task.missionId);
      const exceeded = budgetExceeded(actualUsage, getMissionBudget(mission));
      if (exceeded) throw new Error(`Economic governor blocked completed task: ${exceeded}`);

      const verification = verifyTaskResult(task);
      if (!verification.ok) {
        this.emit("task.verification_failed", { taskId: task.id, agentId, reason: verification.reason });
        throw new Error(`Task result verification failed: ${verification.reason}`);
      }
      const followUpPlan = planFollowUp(task.result, task);
      if (followUpPlan) {
        if (this.state.tasks.length >= ATLAS_CONFIG.limits.maxTasks) throw new Error(`Task limit reached: ${ATLAS_CONFIG.limits.maxTasks}`);
        if (hasExistingFollowUp(this.state, task)) {
          this.emit("task.followup_skipped", { sourceTaskId: task.id, reason: "existing follow-up prevents duplicate replay" });
        } else {
          const followUpTask = createFollowUpTask(task, followUpPlan);
          this.state.tasks.push(followUpTask);
          this.emit("task.followup_created", { sourceTaskId: task.id, followUpTaskId: followUpTask.id, action: followUpPlan.action, agentId: followUpPlan.assignedAgent });
        }
      }
      task.status = "completed";
      task.updatedAt = new Date().toISOString();
      const checkpoint = createMissionCheckpoint(this.state, task);
      if (checkpoint) this.emit("mission.checkpoint_created", { missionId: checkpoint.missionId, taskId: checkpoint.taskId, checkpointId: checkpoint.id, stage: checkpoint.stage, stateHash: checkpoint.stateHash });
      this.emit("task.completed", { taskId: task.id, agentId, attempts: task.attempts, resourceUsage: task.resourceUsage });
      this.state.status = "idle";
    } catch (error) {
      const executionRuntimeMs = Math.max(0, Date.now() - executionStartedAt);
      const observed = getFailedExecutionResourceUsage(error);
      if (!attemptUsageRecorded && (observed || executionRuntimeMs > 0)) recordTaskResourceUsage(task, executionRuntimeMs, observed);

      const message = error instanceof Error ? error.message : String(error);
      const attempts = task.attempts ?? 1;
      const maxAttempts = task.maxAttempts ?? ATLAS_CONFIG.limits.defaultMaxTaskAttempts;
      const assessment = classifyFailure(error, task);
      task.failureClass = assessment.class;
      task.recoveryAction = assessment.action;
      task.lastError = message;
      this.emit("task.failure_classified", { taskId: task.id, class: assessment.class, action: assessment.action, retryable: assessment.retryable, reason: assessment.reason, error: message });
      if (assessment.class === "terminal" && /cancellation was not confirmed/i.test(message)) {
        task.maxAttempts = attempts;
        task.status = "failed";
        task.nextAttemptAt = undefined;
        task.updatedAt = new Date().toISOString();
        this.emit("task.cancellation_unconfirmed", { taskId: task.id, attempt: attempts, error: message });
        this.state.status = "error";
        throw error;
      }
      if (assessment.retryable && attempts < maxAttempts) {
        const delay = Math.min(ATLAS_CONFIG.limits.retryBaseDelayMs * 2 ** (attempts - 1), 60_000);
        task.status = "pending";
        task.nextAttemptAt = new Date(Date.now() + delay).toISOString();
        task.updatedAt = new Date().toISOString();
        this.emit("task.retry_scheduled", { taskId: task.id, attempt: attempts, nextAttemptAt: task.nextAttemptAt, delayMs: delay, error: message, failureClass: assessment.class });
        this.state.status = "idle";
        return;
      }
      task.status = "failed";
      task.nextAttemptAt = undefined;
      task.updatedAt = new Date().toISOString();
      this.emit("task.failed", { taskId: task.id, error: message, attempts, maxAttempts, failureClass: assessment.class, recoveryAction: assessment.action });
      this.state.status = "error";
      throw error;
    }
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string, onTimeout: () => void): Promise<T> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    return new Promise<T>((resolve, reject) => {
      const settle = (callback: () => void): void => { if (timeout) clearTimeout(timeout); callback(); };
      promise.then((value) => { if (!timedOut) settle(() => resolve(value)); }, (error) => { if (!timedOut) settle(() => reject(error)); });
      timeout = setTimeout(async () => {
        timedOut = true;
        onTimeout();
        const cancellationConfirmed = await Promise.race([promise.then(() => true, () => true), new Promise<boolean>((resolveGrace) => { setTimeout(() => resolveGrace(false), CANCELLATION_GRACE_MS); })]);
        reject(new Error(cancellationConfirmed ? message : `${message}; cancellation was not confirmed within ${CANCELLATION_GRACE_MS}ms`));
      }, timeoutMs);
    });
  }

  private emit(type: string, payload: Record<string, unknown>): void {
    this.state.events.push({ id: crypto.randomUUID(), type, timestamp: new Date().toISOString(), payload });
    if (this.state.events.length > ATLAS_CONFIG.limits.maxEvents) this.state.events.splice(0, this.state.events.length - ATLAS_CONFIG.limits.maxEvents);
  }
}
