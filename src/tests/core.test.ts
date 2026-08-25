import assert from "node:assert/strict";
import { verifyTaskResult } from "../core/verifier";
import { TaskScheduler } from "../core/scheduler";
import { AtlasCore } from "../core/atlas";
import { MissionController } from "../core/mission";
import { TaskEngine } from "../core/task-engine";
import { clearState, parseState } from "../data/store";
import { agentRegistry } from "../agents";
import type { AtlasTask, AtlasState, AtlasAgentId } from "../core/types";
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
  assert.equal(verifyTaskResult(task()).ok, false, "an agent without a result must never be treated as successful");
  assert.equal(verifyTaskResult(task({ result: { status: "completed", summary: "Verified result" } })).ok, true, "a structured completed result should pass the baseline verifier");
  assert.equal(verifyTaskResult(task({ result: { status: "completed", summary: "Degraded result", degraded: true } })).ok, false, "degraded agent results must never pass verification");
  assert.equal(verifyTaskResult(task({ result: { status: "failed", summary: "Not successful" } })).ok, false, "failed agent results must never pass verification");
  assert.equal(verifyTaskResult(task({ kind: "prospecting", result: { status: "completed", summary: "No prospects", prospectsFound: 0, prospects: [] } })).ok, false, "prospecting must not pass verification with zero discovered prospects");
  assert.equal(verifyTaskResult(task({ kind: "research", result: { status: "completed", summary: "Research complete", website: "https://example.com", evidenceAdded: 0 } })).ok, false, "research must not pass verification without evidence");
  assert.equal(verifyTaskResult(task({ kind: "research", result: { status: "completed", summary: "Research complete", website: "https://example.com", evidenceAdded: 2 } })).ok, true, "research with a source and collected evidence should pass verification");

  assert.throws(() => parseState("{invalid-json"), /invalid JSON/, "corrupt persisted state must fail closed instead of silently resetting");
  assert.throws(() => parseState(JSON.stringify({ status: "idle", schemaVersion: 999, tasks: [], events: [] })), /unsupported schema version/, "unsupported persisted schemas must fail closed");

  const core = {
    getState: () => ({ status: "idle" as const, tasks: [task({ id: "low", priority: "low" }), task({ id: "critical", priority: "critical" }), task({ id: "high", priority: "high" })], events: [] }),
    claimTask: (id: string, workerId: string) => {
      const candidate = ["critical", "high", "low"].map((taskId) => ({ id: taskId })).find((item) => item.id === id);
      return candidate ? task({ id: candidate.id, leaseOwner: workerId }) : null;
    },
    executeTask: async (candidate: AtlasTask) => ({ ...candidate, status: "completed" as const }),
  } as unknown as AtlasCoreType;
  const scheduler = new TaskScheduler(core, { maxTasksPerCycle: 2, workerId: "test-worker" });
  const scheduled = await scheduler.runCycle();
  assert.deepEqual(scheduled.map((item) => item.id), ["critical", "high"], "scheduler must honor priority ordering and cycle limits");

  const missionScopedCore = {
    getState: () => ({ status: "idle" as const, tasks: [task({ id: "other", priority: "critical", missionId: "other-mission" }), task({ id: "target", priority: "low", missionId: "target-mission" })], events: [] }),
    claimTask: (id: string, workerId: string) => id === "target" ? task({ id, missionId: "target-mission", leaseOwner: workerId }) : null,
    executeTask: async (candidate: AtlasTask) => ({ ...candidate, status: "completed" as const }),
  } as unknown as AtlasCoreType;
  const missionScoped = await new TaskScheduler(missionScopedCore, { maxTasksPerCycle: 1, workerId: "mission-worker", missionId: "target-mission" }).runCycle();
  assert.deepEqual(missionScoped.map((item) => item.id), ["target"], "mission-scoped scheduling must never execute an unrelated higher-priority task");

  const claimedIds = new Set<string>();
  const concurrentCore = {
    getState: () => ({ status: "idle" as const, tasks: [task({ id: "shared", priority: "high" })], events: [] }),
    claimTask: (id: string, workerId: string) => { if (claimedIds.has(id)) return null; claimedIds.add(id); return task({ id, priority: "high", leaseOwner: workerId }); },
    executeTask: async (candidate: AtlasTask) => { await new Promise((resolve) => setTimeout(resolve, 10)); return { ...candidate, status: "completed" as const }; },
  } as unknown as AtlasCoreType;
  const [first, second] = await Promise.all([
    new TaskScheduler(concurrentCore, { workerId: "worker-a" }).runCycle(),
    new TaskScheduler(concurrentCore, { workerId: "worker-b" }).runCycle(),
  ]);
  assert.equal(first.length + second.length, 1, "a task lease must prevent duplicate concurrent execution");

  clearState();
  const realCore = new AtlasCore();
  const unclaimed = realCore.createTask("lease-protected task");
  await assert.rejects(realCore.executeTask(unclaimed, "unclaimed-worker"), /Task lease is not valid for execution/, "execution must reject tasks that have not been claimed by the worker");

  const claimed = realCore.claimTask(unclaimed.id, "renew-worker", 1_000);
  assert.ok(claimed, "a pending task should be claimable");
  const previousExpiry = Date.parse(claimed!.leaseExpiresAt!);
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(realCore.renewTaskLease(unclaimed.id, "renew-worker", 2_000), true, "the active worker should be able to renew its lease before expiry");
  const renewed = realCore.getState().tasks.find((item) => item.id === unclaimed.id);
  assert.ok(renewed, "renewed task should remain in state");
  assert.ok(Date.parse(renewed!.leaseExpiresAt!) > previousExpiry, "lease renewal must extend the expiry beyond the original lease");
  assert.throws(() => realCore.updateTask(unclaimed.id, { status: "completed" } as unknown as Partial<Pick<AtlasTask, "title" | "description" | "priority">>), /status must be changed through the task execution lifecycle/, "direct task status mutation must not bypass the execution lifecycle");
  clearState();

  const missionCore = new AtlasCore();
  const missionController = new MissionController(missionCore);
  await missionController.runMission({ title: "mission lifecycle test", description: "verify mission state follows task completion", constraints: ["test-only"] }, 2);
  const missionState = missionCore.getState();
  assert.equal(missionState.missions?.length, 1, "running a mission must create a durable mission record");
  assert.equal(missionState.missions?.[0]?.status, "completed", "mission must complete only after its task completes");
  assert.equal(missionState.missions?.[0]?.constraints[0], "test-only", "mission constraints must persist");
  assert.equal(missionState.tasks.filter((item) => item.missionId === missionState.missions?.[0]?.id).length, 1, "mission must own its task");

  const criteriaAgentId = "test-mission-criteria-agent" as AtlasAgentId;
  agentRegistry.register({ id: criteriaAgentId, name: "Mission Criteria Test Agent", description: "Verifies explicit mission success criteria enforcement.", capabilities: ["test"], async run(agentTask: AtlasTask): Promise<void> { agentTask.result = { status: "completed", summary: "Mission task complete" }; } });
  const criteriaMission = missionCore.createMission("criteria mission", "must verify explicit success criteria", { successCriteria: ["evidence collected", "result delivered"] });
  const criteriaTask = missionCore.createTask("criteria task", "completed without explicit criteria", "medium", { missionId: criteriaMission.id, assignedAgent: criteriaAgentId });
  const criteriaClaimed = missionCore.claimTask(criteriaTask.id, "criteria-worker");
  assert.ok(criteriaClaimed, "criteria task should be claimable");
  await missionCore.executeTask(criteriaClaimed!, "criteria-worker");
  assert.throws(() => missionCore.updateMissionStatus(criteriaMission.id, "completed"), /Mission success criteria not verified/, "a mission with explicit success criteria must not complete without independently recorded criteria evidence");
  clearState();
  agentRegistry.unregister(criteriaAgentId);

  let cancellationObserved = false;
  const cancellationAgentId = "test-cancellation-agent" as AtlasAgentId;
  agentRegistry.register({ id: cancellationAgentId, name: "Cancellation Test Agent", description: "Verifies cooperative cancellation propagation.", capabilities: ["test"], async run(_task: AtlasTask, signal?: AbortSignal): Promise<void> { await new Promise<void>((resolve) => { if (signal?.aborted) { cancellationObserved = true; resolve(); return; } signal?.addEventListener("abort", () => { cancellationObserved = true; resolve(); }, { once: true }); }); } });

  const stubbornAgentId = "test-stubborn-timeout-agent" as AtlasAgentId;
  let staleTaskReference: AtlasTask | undefined;
  let releaseStubbornAgent: (() => void) | undefined;
  let stubbornAgentFinished: (() => void) | undefined;
  const stubbornAgentDone = new Promise<void>((resolve) => { stubbornAgentFinished = resolve; });
  agentRegistry.register({
    id: stubbornAgentId,
    name: "Stubborn Timeout Test Agent",
    description: "Verifies that timed-out work cannot mutate task state after the execution boundary.",
    capabilities: ["test"],
    async run(agentTask: AtlasTask): Promise<void> {
      staleTaskReference = agentTask;
      await new Promise<void>((resolve) => { releaseStubbornAgent = resolve; });
      agentTask.result = { status: "completed", summary: "STALE RESULT MUST NOT COMMIT" };
      stubbornAgentFinished?.();
    },
  });

  try {
    const cancellationState: AtlasState = { status: "idle", tasks: [], events: [] };
    const cancellationTask = task({ assignedAgent: cancellationAgentId, maxAttempts: 1 });
    const engine = new TaskEngine(cancellationState, { taskTimeoutMs: 10 });
    await assert.rejects(engine.execute(cancellationTask), /timed out after 10ms/, "timed-out tasks must fail rather than remain running");
    assert.equal(cancellationObserved, true, "task timeout must abort the active agent operation");
    assert.equal(cancellationTask.status, "failed", "timed-out task must transition to failed when retries are exhausted");

    const stubbornState: AtlasState = { status: "idle", tasks: [], events: [] };
    const stubbornTask = task({ assignedAgent: stubbornAgentId, maxAttempts: 3 });
    const stubbornEngine = new TaskEngine(stubbornState, { taskTimeoutMs: 10 });
    const execution = assert.rejects(stubbornEngine.execute(stubbornTask), /timed out after 10ms.*cancellation was not confirmed/, "an uncooperative agent must still time out and report unconfirmed cancellation");
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(staleTaskReference, "the stubborn agent should receive an execution task snapshot");
    const timeoutError = await execution;
    assert.ok(timeoutError instanceof Error, "uncooperative execution should reject with an error");
    assert.equal(stubbornTask.status, "failed", "an operation that ignores cancellation must not be automatically retried while the original operation may still be active");
    assert.equal(stubbornTask.maxAttempts, 1, "unconfirmed cancellation must exhaust retries to prevent duplicate execution");
    assert.equal(stubbornTask.result, undefined, "a stale agent completion must not mutate authoritative task state");
    releaseStubbornAgent?.();
    await stubbornAgentDone;
    assert.equal(staleTaskReference?.result?.summary, "STALE RESULT MUST NOT COMMIT", "the stale agent may finish its isolated snapshot without gaining authority to commit it");
  } finally {
    releaseStubbornAgent?.();
    await Promise.race([stubbornAgentDone, new Promise((resolve) => setTimeout(resolve, 100))]);
    agentRegistry.unregister(cancellationAgentId);
    agentRegistry.unregister(stubbornAgentId);
  }

  console.log("ATLAS core tests passed");
}

runCoreTests().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
