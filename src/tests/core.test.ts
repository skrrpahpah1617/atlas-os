import assert from "node:assert/strict";
import { verifyTaskResult } from "../core/verifier";
import { TaskScheduler } from "../core/scheduler";
import { AtlasCore } from "../core/atlas";
import { clearState, parseState } from "../data/store";
import type { AtlasTask } from "../core/types";
import type { AtlasCore as AtlasCoreType } from "../core/atlas";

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

  assert.equal(
    verifyTaskResult(
      task({
        kind: "prospecting",
        result: { status: "completed", summary: "No prospects", prospectsFound: 0, prospects: [] },
      }),
    ).ok,
    false,
    "prospecting must not pass verification with zero discovered prospects",
  );

  assert.equal(
    verifyTaskResult(
      task({
        kind: "research",
        result: { status: "completed", summary: "Research complete", website: "https://example.com", evidenceAdded: 0 },
      }),
    ).ok,
    false,
    "research must not pass verification without evidence",
  );

  assert.equal(
    verifyTaskResult(
      task({
        kind: "research",
        result: { status: "completed", summary: "Research complete", website: "https://example.com", evidenceAdded: 2 },
      }),
    ).ok,
    true,
    "research with a source and collected evidence should pass verification",
  );

  assert.throws(
    () => parseState("{invalid-json"),
    /invalid JSON/,
    "corrupt persisted state must fail closed instead of silently resetting",
  );

  assert.throws(
    () => parseState(JSON.stringify({ status: "idle", schemaVersion: 999, tasks: [], events: [] })),
    /unsupported schema version/,
    "unsupported persisted schemas must fail closed",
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
    claimTask: (id: string, workerId: string) => {
      const candidate = ["critical", "high", "low"]
        .map((taskId) => ({ id: taskId }))
        .find((item) => item.id === id);
      return candidate ? task({ id: candidate.id, leaseOwner: workerId }) : null;
    },
    executeTask: async (candidate: AtlasTask) => ({
      ...candidate,
      status: "completed" as const,
    }),
  } as unknown as AtlasCoreType;

  const scheduler = new TaskScheduler(core, { maxTasksPerCycle: 2, workerId: "test-worker" });
  const scheduled = await scheduler.runCycle();
  assert.deepEqual(
    scheduled.map((item) => item.id),
    ["critical", "high"],
    "scheduler must honor priority ordering and cycle limits",
  );

  const claimedIds = new Set<string>();
  const concurrentCore = {
    getState: () => ({
      status: "idle" as const,
      tasks: [task({ id: "shared", priority: "high" })],
      events: [],
    }),
    claimTask: (id: string, workerId: string) => {
      if (claimedIds.has(id)) return null;
      claimedIds.add(id);
      return task({ id, priority: "high", leaseOwner: workerId });
    },
    executeTask: async (candidate: AtlasTask) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { ...candidate, status: "completed" as const };
    },
  } as unknown as AtlasCoreType;

  const [first, second] = await Promise.all([
    new TaskScheduler(concurrentCore, { workerId: "worker-a" }).runCycle(),
    new TaskScheduler(concurrentCore, { workerId: "worker-b" }).runCycle(),
  ]);

  assert.equal(first.length + second.length, 1, "a task lease must prevent duplicate concurrent execution");

  clearState();
  const realCore = new AtlasCore();
  const unclaimed = realCore.createTask("lease-protected task");
  await assert.rejects(
    realCore.executeTask(unclaimed, "unclaimed-worker"),
    /Task lease is not valid for execution/,
    "execution must reject tasks that have not been claimed by the worker",
  );
  clearState();

  console.log("ATLAS core tests passed");
}

runCoreTests().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
