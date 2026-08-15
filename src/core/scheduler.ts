import type { AtlasState, AtlasTask, TaskPriority } from "./types";
import { AtlasCore } from "./atlas";

const priorityRank: Record<TaskPriority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export interface SchedulerOptions {
  maxTasksPerCycle?: number;
}

export class TaskScheduler {
  constructor(
    private readonly core: AtlasCore,
    private readonly options: SchedulerOptions = {},
  ) {}

  async runCycle(): Promise<AtlasTask[]> {
    const state: AtlasState = this.core.getState();
    const limit = Math.max(1, this.options.maxTasksPerCycle ?? 10);
    const now = Date.now();

    const pending = state.tasks
      .filter((task) => {
        if (task.status !== "pending") return false;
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

    for (const task of pending) {
      try {
        const result = await this.core.executeTask(task);
        if (result.status === "completed") completed.push(result);
      } catch {
        // TaskEngine records terminal failures and schedules bounded retries.
        // Continue the cycle so one task cannot block unrelated work.
      }
    }

    return completed;
  }
}
