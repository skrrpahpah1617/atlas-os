import type { AtlasState, AtlasTask, TaskPriority } from "./types";
import { AtlasCore } from "./atlas";
import { ATLAS_CONFIG } from "./config";

const priorityRank: Record<TaskPriority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export interface SchedulerOptions {
  maxTasksPerCycle?: number;
  maxConcurrency?: number;
  workerId?: string;
  leaseMs?: number;
  missionId?: string;
}

function dependenciesReady(state: AtlasState, task: AtlasTask): boolean {
  const dependencies = task.dependsOnTaskIds ?? [];
  if (dependencies.length === 0) return true;
  return dependencies.every((dependencyId) => state.tasks.some((candidate) => candidate.id === dependencyId && candidate.status === "completed"));
}

export class TaskScheduler {
  private readonly workerId: string;

  constructor(
    private readonly core: AtlasCore,
    private readonly options: SchedulerOptions = {},
  ) {
    this.workerId = options.workerId?.trim() || `worker-${crypto.randomUUID()}`;
  }

  async runCycle(): Promise<AtlasTask[]> {
    const state: AtlasState = this.core.getState();
    const limit = Math.max(1, this.options.maxTasksPerCycle ?? 10);
    const concurrency = Math.min(limit, Math.max(1, this.options.maxConcurrency ?? 1));
    const now = Date.now();

    const pending = state.tasks
      .filter((task) => {
        if (task.status !== "pending") return false;
        if (this.options.missionId && task.missionId !== this.options.missionId) return false;
        if (!dependenciesReady(state, task)) return false;
        if (!task.nextAttemptAt) return true;
        return Date.parse(task.nextAttemptAt) <= now;
      })
      .sort((a, b) => {
        const priority = priorityRank[b.priority] - priorityRank[a.priority];
        if (priority !== 0) return priority;
        return a.createdAt.localeCompare(b.createdAt);
      })
      .slice(0, limit);

    const completed: AtlasTask[] = [];
    for (let index = 0; index < pending.length; index += concurrency) {
      const batchCandidates = pending.slice(index, index + concurrency);
      const claimed: AtlasTask[] = [];
      for (const candidate of batchCandidates) {
        const lease = this.core.claimTask(
          candidate.id,
          this.workerId,
          this.options.leaseMs ?? ATLAS_CONFIG.limits.defaultTaskLeaseMs,
        );
        if (lease) claimed.push(lease);
      }

      const results = await Promise.allSettled(claimed.map((task) => this.core.executeTask(task, this.workerId)));
      for (const result of results) {
        if (result.status === "fulfilled" && result.value.status === "completed") completed.push(result.value);
      }
    }

    return completed;
  }
}
