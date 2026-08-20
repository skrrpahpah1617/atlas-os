import type { AtlasMission, AtlasState } from "./types";

export interface MissionLifecycleCore {
  getState(): AtlasState;
  updateMissionStatus(id: string, status: AtlasMission["status"]): AtlasMission | null;
}

/**
 * Reconciles mission status from durable task state without inventing work.
 * Failed terminal tasks block the mission; only a clean task graph can advance
 * a mission automatically to running or completed.
 */
export function reconcileMissionStatuses(core: MissionLifecycleCore): void {
  const state = core.getState();
  for (const mission of state.missions ?? []) {
    if (["completed", "failed", "cancelled"].includes(mission.status)) continue;

    const tasks = state.tasks.filter((task) => task.missionId === mission.id);
    if (tasks.length === 0) continue;

    const hasFailed = tasks.some((task) => task.status === "failed");
    const allCompleted = tasks.every((task) => task.status === "completed");
    const hasActiveWork = tasks.some((task) => task.status === "pending" || task.status === "running");

    if (allCompleted) {
      try {
        core.updateMissionStatus(mission.id, "completed");
      } catch {
        // Success criteria or another terminal invariant may still be unmet.
        if (mission.status !== "blocked") core.updateMissionStatus(mission.id, "blocked");
      }
      continue;
    }

    if (hasFailed) {
      if (mission.status !== "blocked") core.updateMissionStatus(mission.id, "blocked");
      continue;
    }

    if (hasActiveWork && (mission.status === "planned" || mission.status === "blocked")) {
      core.updateMissionStatus(mission.id, "running");
    }
  }
}
