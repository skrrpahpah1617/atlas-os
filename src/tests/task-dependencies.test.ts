import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { TaskScheduler } from "../core/scheduler";
import { clearState } from "../data/store";
import type { AtlasState, AtlasTask } from "../core/types";

function task(id: string, overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return { id, title: id, priority: "medium", status: "pending", createdAt: now, updatedAt: now, ...overrides };
}

async function run(): Promise<void> {
  const core = new AtlasCore();
  const mission = core.createMission("dependency mission", "execute staged work in order");
  const first = core.createTask("research", "research", "high", { missionId: mission.id });
  const second = core.createTask("analysis", "analysis", "high", { missionId: mission.id, dependsOnTaskIds: [first.id] });
  assert.deepEqual(second.dependsOnTaskIds, [first.id], "task dependencies must persist");
  assert.equal(core.claimTask(second.id, "claim-boundary-worker"), null, "direct task claims must not bypass unfinished prerequisites");
  assert.throws(
    () => core.createTask("bad dependency", "", "medium", { missionId: mission.id, dependsOnTaskIds: ["missing-task"] }),
    /dependency not found/,
    "unknown dependencies must fail closed",
  );

  const otherMission = core.createMission("other mission", "must not share task dependencies");
  assert.throws(
    () => core.createTask("cross mission", "", "medium", { missionId: otherMission.id, dependsOnTaskIds: [first.id] }),
    /same mission/,
    "mission-scoped tasks must not depend on another mission's task",
  );

  const blockedState: AtlasState = {
    status: "idle",
    tasks: [
      task("dependency", { status: "pending" }),
      task("dependent", { status: "pending", dependsOnTaskIds: ["dependency"], priority: "critical" }),
      task("independent", { status: "pending", priority: "low" }),
    ],
    events: [],
  };
  const executed: string[] = [];
  const schedulerCore = {
    getState: () => structuredClone(blockedState),
    claimTask: (id: string, workerId: string) => {
      const candidate = blockedState.tasks.find((item) => item.id === id);
      return candidate ? { ...candidate, leaseOwner: workerId, leaseToken: "token", leaseExpiresAt: new Date(Date.now() + 10_000).toISOString() } : null;
    },
    executeTask: async (candidate: AtlasTask) => {
      executed.push(candidate.id);
      return { ...candidate, status: "completed" as const };
    },
  } as unknown as import("../core/atlas").AtlasCore;

  const firstCycle = await new TaskScheduler(schedulerCore, { maxTasksPerCycle: 1, workerId: "dependency-worker" }).runCycle();
  assert.deepEqual(firstCycle.map((item) => item.id), ["dependency"], "blocked dependent work must not be claimed even when it has higher priority");
  assert.deepEqual(executed, ["dependency"], "scheduler must execute the prerequisite before the dependent task");

  blockedState.tasks.find((item) => item.id === "dependency")!.status = "completed";
  const secondCycle = await new TaskScheduler(schedulerCore, { maxTasksPerCycle: 1, workerId: "dependency-worker" }).runCycle();
  assert.deepEqual(secondCycle.map((item) => item.id), ["dependent"], "dependent work must become executable after all prerequisites complete");

  clearState();
  console.log("ATLAS task dependency tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
