import assert from "node:assert/strict";
import { runHeartbeat } from "../core/heartbeat";
import { reconcileMissionStatuses } from "../core/mission-lifecycle";
import type { AtlasState, AtlasTask, AtlasMission, TaskPriority, MissionStatus } from "../core/types";

function makeTask(id: string, priority: TaskPriority = "high", status: AtlasTask["status"] = "pending", missionId?: string): AtlasTask {
  const now = new Date().toISOString();
  return { id, missionId, title: id, priority, status, createdAt: now, updatedAt: now };
}

function updateMission(state: AtlasState, id: string, status: MissionStatus): AtlasMission | null {
  const mission = state.missions?.find((item) => item.id === id);
  if (!mission) return null;
  mission.status = status;
  return structuredClone(mission);
}

async function run(): Promise<void> {
  const events: string[] = [];
  const idleState: AtlasState = { status: "idle", schemaVersion: 2, revision: 0, missions: [], checkpoints: [], tasks: [], events: [] };
  const idleCore = {
    getState: () => structuredClone(idleState),
    runPendingTasks: async () => [],
    updateMissionStatus: () => null,
    emit: (type: string) => { events.push(type); },
  };
  const idle = await runHeartbeat(idleCore);
  assert.equal(idle.status, "idle");
  assert.deepEqual(idle.selectedTaskIds, []);
  assert.deepEqual(events, ["heartbeat.started", "heartbeat.completed"]);

  const lowTask = makeTask("task-low", "low");
  const criticalTask = makeTask("task-critical", "critical");
  const state: AtlasState = {
    status: "idle",
    schemaVersion: 2,
    revision: 0,
    missions: [],
    checkpoints: [],
    tasks: [lowTask, criticalTask],
    events: [],
  };
  const activeCore = {
    getState: () => structuredClone(state),
    runPendingTasks: async () => {
      criticalTask.status = "completed";
      return [structuredClone(criticalTask)];
    },
    updateMissionStatus: () => null,
    emit: (type: string) => { events.push(type); },
  };
  const report = await runHeartbeat(activeCore, { maxTasks: 1, workerId: "heartbeat-test" });
  assert.equal(report.status, "executed");
  assert.deepEqual(report.selectedTaskIds, ["task-critical"]);
  assert.deepEqual(report.completedTaskIds, ["task-critical"]);
  assert.deepEqual(report.failedTaskIds, []);
  assert.equal(events.at(-2), "heartbeat.started");
  assert.equal(events.at(-1), "heartbeat.completed");

  const mission: AtlasMission = {
    id: "mission-1",
    title: "Lifecycle test",
    objective: "exercise automatic mission status reconciliation",
    constraints: [],
    successCriteria: [],
    priority: "high",
    status: "planned",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const missionTask = makeTask("mission-task", "high", "pending", mission.id);
  const lifecycleState: AtlasState = {
    status: "idle",
    schemaVersion: 2,
    revision: 0,
    missions: [mission],
    checkpoints: [],
    tasks: [missionTask],
    events: [],
  };
  const lifecycleCore = {
    getState: () => structuredClone(lifecycleState),
    updateMissionStatus: (id: string, status: MissionStatus) => updateMission(lifecycleState, id, status),
  };
  reconcileMissionStatuses(lifecycleCore);
  assert.equal(lifecycleState.missions?.[0]?.status, "running");

  missionTask.status = "failed";
  reconcileMissionStatuses(lifecycleCore);
  assert.equal(lifecycleState.missions?.[0]?.status, "blocked");

  missionTask.status = "completed";
  reconcileMissionStatuses(lifecycleCore);
  assert.equal(lifecycleState.missions?.[0]?.status, "completed");

  console.log("ATLAS heartbeat and mission lifecycle tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
