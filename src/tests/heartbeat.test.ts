import assert from "node:assert/strict";
import { runHeartbeat } from "../core/heartbeat";
import type { AtlasState, AtlasTask, TaskPriority } from "../core/types";

function makeTask(id: string, priority: TaskPriority = "high", status: AtlasTask["status"] = "pending"): AtlasTask {
  const now = new Date().toISOString();
  return { id, title: id, priority, status, createdAt: now, updatedAt: now };
}

async function run(): Promise<void> {
  const events: string[] = [];
  const idleState: AtlasState = { status: "idle", schemaVersion: 2, revision: 0, missions: [], checkpoints: [], tasks: [], events: [] };
  const idleCore = {
    getState: () => structuredClone(idleState),
    runPendingTasks: async () => [],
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
    emit: (type: string) => { events.push(type); },
  };
  const report = await runHeartbeat(activeCore, { maxTasks: 1, workerId: "heartbeat-test" });
  assert.equal(report.status, "executed");
  assert.deepEqual(report.selectedTaskIds, ["task-critical"]);
  assert.deepEqual(report.completedTaskIds, ["task-critical"]);
  assert.deepEqual(report.failedTaskIds, []);
  assert.equal(events.at(-2), "heartbeat.started");
  assert.equal(events.at(-1), "heartbeat.completed");
  console.log("ATLAS heartbeat tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
