import type { AtlasMission, AtlasTask, TaskPriority } from "./types";
import { AtlasCore } from "./atlas";

export interface MissionObjective {
  title: string;
  description?: string;
  priority?: TaskPriority;
  input?: Record<string, unknown>;
  constraints?: string[];
  successCriteria?: string[];
}

export class MissionController {
  constructor(private readonly core: AtlasCore) {}

  createMission(objective: MissionObjective): AtlasTask {
    const mission = this.core.createMission(
      objective.title,
      objective.description ?? objective.title,
      {
        constraints: objective.constraints,
        successCriteria: objective.successCriteria,
        priority: objective.priority,
      },
    );

    return this.core.createTask(
      objective.title,
      objective.description ?? objective.title,
      objective.priority ?? "medium",
      {
        missionId: mission.id,
        kind: "general",
        input: {
          ...objective.input,
          successCriteria: mission.successCriteria,
        },
      },
    );
  }

  async runMission(objective: MissionObjective, maxCycles = 10): Promise<void> {
    if (!Number.isInteger(maxCycles) || maxCycles < 1) {
      throw new Error("maxCycles must be a positive integer");
    }

    const missionTask = this.createMission(objective);
    const missionId = missionTask.missionId;
    if (!missionId) {
      throw new Error("Mission task was created without a mission ID");
    }

    this.core.updateMissionStatus(missionId, "running");

    for (let cycle = 0; cycle < maxCycles; cycle += 1) {
      const stateBefore = this.core.getState();
      const missionTasksBefore = stateBefore.tasks.filter(
        (task) => task.missionId === missionId,
      );
      const pendingBefore = missionTasksBefore.filter(
        (task) => task.status === "pending",
      ).length;

      if (pendingBefore === 0) {
        this.finalizeMission(missionId);
        return;
      }

      await this.core.runPendingTasks(1, missionId);

      const stateAfter = this.core.getState();
      const missionTasksAfter = stateAfter.tasks.filter(
        (task) => task.missionId === missionId,
      );
      const pendingAfter = missionTasksAfter.filter(
        (task) => task.status === "pending",
      ).length;
      const runningAfter = missionTasksAfter.filter(
        (task) => task.status === "running",
      ).length;
      const failedAfter = missionTasksAfter.filter(
        (task) => task.status === "failed",
      ).length;

      if (pendingAfter === 0 && runningAfter === 0) {
        this.finalizeMission(missionId);
        return;
      }

      if (failedAfter > 0 && pendingAfter === 0 && runningAfter === 0) {
        this.core.updateMissionStatus(missionId, "failed");
        return;
      }

      if (pendingAfter >= pendingBefore && runningAfter === 0) {
        this.core.updateMissionStatus(missionId, "blocked");
        return;
      }
    }

    this.core.updateMissionStatus(missionId, "blocked");
  }

  private finalizeMission(missionId: string): AtlasMission | null {
    const state = this.core.getState();
    const missionTasks = state.tasks.filter((task) => task.missionId === missionId);

    if (missionTasks.length === 0) {
      return this.core.updateMissionStatus(missionId, "failed");
    }

    if (missionTasks.some((task) => task.status === "failed")) {
      return this.core.updateMissionStatus(missionId, "failed");
    }

    if (missionTasks.every((task) => task.status === "completed")) {
      return this.core.updateMissionStatus(missionId, "completed");
    }

    return this.core.updateMissionStatus(missionId, "blocked");
  }
}
