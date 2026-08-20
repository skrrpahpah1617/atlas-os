import assert from "node:assert/strict";
import { TaskScheduler } from "../core/scheduler";
import type { AtlasTask } from "../core/types";
import type { AtlasCore as AtlasCoreType } from "../core/atlas";

function task(id: string): AtlasTask {
  const now = new Date().toISOString();
  return {
    id,
    title: id,
    priority: "medium",
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
}

async function run(): Promise<void> {
  const claimed = new Set<string>();
  let active = 0;
  let maxActive = 0;
  const core = {
    getState: () => ({
      status: "idle" as const,
      tasks: [task("a"), task("b"), task("c")],
      events: [],
    }),
    claimTask: (id: string, workerId: string) => {
      if (claimed.has(id)) return null;
      claimed.add(id);
      return { ...task(id), leaseOwner: workerId, leaseToken: id };
    },
    executeTask: async (candidate: AtlasTask) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
      return { ...candidate, status: "completed" as const };
    },
  } as unknown as AtlasCoreType;

  const completed = await new TaskScheduler(core, {
    maxTasksPerCycle: 3,
    maxConcurrency: 2,
    workerId: "parallel-test-worker",
  }).runCycle();

  assert.equal(completed.length, 3, "all independently runnable tasks should complete");
  assert.equal(maxActive, 2, "scheduler must never exceed the configured concurrency bound");

  const serial = await new TaskScheduler({
    ...core,
    getState: () => ({ status: "idle" as const, tasks: [task("x"), task("y")], events: [] }),
  } as unknown as AtlasCoreType, {
    maxTasksPerCycle: 2,
    workerId: "serial-test-worker",
  }).runCycle();
  assert.equal(serial.length, 2, "default concurrency must remain backward-compatible");

  console.log("ATLAS bounded scheduler concurrency tests passed");
}

run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
