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

    const pending = state.tasks
      .filter((task) => task.status === "pending")
      .sort((a, b) => {
        const priority = priorityRank[b.priority] - priorityRank[a.priority];
        if (priority !== 0) return priority;
        return a.createdAt.localeCompare(b.createdAt);
      })
      .slice(0, limit);

    const completed: AtlasTask[] = [];

    for (const task of pending) {
      try {
        completed.push(await this.core.executeTask(task));
      } catch {
        // TaskEngine records the failure. Continue the cycle so one failed
        // task cannot block unrelated work.
      }
    }

    return completed;
  }
}
