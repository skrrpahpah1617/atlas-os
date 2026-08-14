import type { AtlasTask, TaskPriority } from "./types";
import { AtlasCore } from "./atlas";

export interface MissionObjective {
  title: string;
  description?: string;
  priority?: TaskPriority;
  input?: Record<string, unknown>;
}

export class MissionController {
  constructor(private readonly core: AtlasCore) {}

  createMission(objective: MissionObjective): AtlasTask {
    return this.core.createTask(
      objective.title,
      objective.description ?? objective.title,
      objective.priority ?? "medium",
      {
        kind: "general",
        input: objective.input,
      },
    );
  }

  async runMission(objective: MissionObjective, maxCycles = 10): Promise<void> {
    this.createMission(objective);

    for (let cycle = 0; cycle < maxCycles; cycle += 1) {
      const stateBefore = this.core.getState();
      const pendingBefore = stateBefore.tasks.filter(
        (task) => task.status === "pending",
      ).length;

      if (pendingBefore === 0) {
        return;
      }

      await this.core.runPendingTasks(1);

      const stateAfter = this.core.getState();
      const pendingAfter = stateAfter.tasks.filter(
        (task) => task.status === "pending",
      ).length;

      if (pendingAfter === 0) {
        return;
      }

      // A cycle that makes no progress prevents accidental infinite loops.
      if (pendingAfter >= pendingBefore) {
        return;
      }
    }
  }
}
