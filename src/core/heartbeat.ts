import type { AtlasState, AtlasTask, TaskPriority, MissionStatus, AtlasMission } from "./types";
import { reconcileMissionStatuses } from "./mission-lifecycle";

export interface HeartbeatOptions {
  maxTasks?: number;
  maxConcurrency?: number;
  missionId?: string;
  workerId?: string;
  leaseMs?: number;
}

export interface HeartbeatReport {
  status: "executed" | "idle" | "blocked";
  observedAt: string;
  selectedTaskIds: string[];
  completedTaskIds: string[];
  failedTaskIds: string[];
  reason?: string;
}

export interface HeartbeatCore {
  getState(): AtlasState;
  runPendingTasks(limit?: number, missionId?: string, workerId?: string, leaseMs?: number, maxConcurrency?: number): Promise<AtlasTask[]>;
  updateMissionStatus(id: string, status: MissionStatus): AtlasMission | null;
  emit(type: string, payload?: Record<string, unknown>): unknown;
}

const priorityRank: Record<TaskPriority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function dependenciesReady(state: AtlasState, task: AtlasTask): boolean {
  const dependencies = task.dependsOnTaskIds ?? [];
  if (dependencies.length === 0) return true;
  return dependencies.every((dependencyId) => state.tasks.some((candidate) => candidate.id === dependencyId && candidate.status === "completed"));
}

function selectableTasks(state: AtlasState, missionId?: string): AtlasTask[] {
  const now = Date.now();
  return state.tasks
    .filter((task) => {
      if (task.status !== "pending") return false;
      if (missionId && task.missionId !== missionId) return false;
      if (!dependenciesReady(state, task)) return false;
      if (!task.nextAttemptAt) return true;
      return Date.parse(task.nextAttemptAt) <= now;
    })
    .sort((a, b) => {
      const priority = priorityRank[b.priority] - priorityRank[a.priority];
      if (priority !== 0) return priority;
      return a.createdAt.localeCompare(b.createdAt);
    });
}

export async function runHeartbeat(core: HeartbeatCore, options: HeartbeatOptions = {}): Promise<HeartbeatReport> {
  const observedAt = new Date().toISOString();
  reconcileMissionStatuses(core);
  const before = core.getState();
  const candidates = selectableTasks(before, options.missionId);
  const selectedTaskIds = candidates.slice(0, Math.max(1, options.maxTasks ?? 1)).map((task) => task.id);

  core.emit("heartbeat.started", {
    missionId: options.missionId,
    selectedTaskIds,
    workerId: options.workerId,
    leaseMs: options.leaseMs,
    maxConcurrency: options.maxConcurrency,
  });

  if (selectedTaskIds.length === 0) {
    const report: HeartbeatReport = {
      status: "idle",
      observedAt,
      selectedTaskIds: [],
      completedTaskIds: [],
      failedTaskIds: [],
      reason: "No executable pending work is currently available.",
    };
    core.emit("heartbeat.completed", { ...report });
    return report;
  }

  const completed = await core.runPendingTasks(selectedTaskIds.length, options.missionId, options.workerId, options.leaseMs, options.maxConcurrency);
  reconcileMissionStatuses(core);
  const after = core.getState();
  const selectedSet = new Set(selectedTaskIds);
  const failedTaskIds = after.tasks
    .filter((task) => selectedSet.has(task.id) && task.status === "failed")
    .map((task) => task.id);
  const completedTaskIds = completed.filter((task) => selectedSet.has(task.id)).map((task) => task.id);
  const report: HeartbeatReport = {
    status: failedTaskIds.length === selectedTaskIds.length ? "blocked" : "executed",
    observedAt,
    selectedTaskIds,
    completedTaskIds,
    failedTaskIds,
    reason: failedTaskIds.length > 0 ? "One or more selected tasks reached a terminal failure; heartbeat did not create replacement work." : undefined,
  };
  core.emit("heartbeat.completed", { ...report });
  return report;
}
