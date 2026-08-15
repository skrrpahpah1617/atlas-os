import assert from "node:assert/strict";
import { verifyTaskResult } from "../core/verifier";
import { TaskScheduler } from "../core/scheduler";
import type { AtlasTask } from "../core/types";
import type { AtlasCore } from "../core/atlas";

function task(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "test task",
    description: "test",
    priority: "medium",
    status: "pending",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function runCoreTests(): Promise<void> {
  assert.equal(
    verifyTaskResult(task()).ok,
    false,
    "an agent without a result must never be treated as successful",
  );

  assert.equal(
    verifyTaskResult(
      task({
        result: { status: "completed", summary: "Verified result" },
      }),
    ).ok,
    true,
    "a structured completed result should pass the baseline verifier",
  );

  assert.equal(
    verifyTaskResult(
      task({
        result: { status: "completed", summary: "Degraded result", degraded: true },
      }),
    ).ok,
    false,
    "degraded agent results must never pass verification",
  );

  assert.equal(
    verifyTaskResult(
      task({
        result: { status: "failed", summary: "Not successful" },
      }),
    ).ok,
    false,
    "failed agent results must never pass verification",
  );

  const core = {
    getState: () => ({
      status: "idle" as const,
      tasks: [
        task({ id: "low", priority: "low" }),
        task({ id: "critical", priority: "critical" }),
        task({ id: "high", priority: "high" }),
      ],
      events: [],
    }),
    executeTask: async (candidate: AtlasTask) => ({
      ...candidate,
      status: "completed" as const,
    }),
  } as unknown as AtlasCore;

  const scheduler = new TaskScheduler(core, { maxTasksPerCycle: 2 });
  const scheduled = await scheduler.runCycle();
  assert.deepEqual(
    scheduled.map((item) => item.id),
    ["critical", "high"],
    "scheduler must honor priority ordering and cycle limits",
  );

  console.log("ATLAS core tests passed");
}

runCoreTests().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
