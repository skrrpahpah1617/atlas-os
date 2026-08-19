import assert from "node:assert/strict";
import { classifyFailure } from "../core/failure-classifier";
import { createMissionCheckpoint, getLatestMissionCheckpoint, validateMissionCheckpoint } from "../core/checkpoints";
import { TaskEngine } from "../core/task-engine";
import type { AtlasState, AtlasTask } from "../core/types";

function baseTask(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "reliability test",
    priority: "medium",
    status: "completed",
    missionId: "mission-1",
    kind: "research",
    result: { status: "completed", summary: "Verified research", website: "https://example.com", evidenceAdded: 2, evidenceReferences: [1, 2] },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const state: AtlasState = {
  status: "idle",
  schemaVersion: 2,
  revision: 3,
  missions: [{ id: "mission-1", title: "Test mission", objective: "Verify recovery", constraints: [], successCriteria: [], priority: "medium", status: "running", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }],
  checkpoints: [],
  tasks: [],
  events: [],
};

async function run(): Promise<void> {
  const checkpointTask = baseTask();
  state.tasks.push(checkpointTask);
  const checkpoint = createMissionCheckpoint(state, checkpointTask);
  assert.ok(checkpoint, "verified research should create a resumable checkpoint");
  assert.equal(checkpoint?.stage, "research_verified");
  assert.equal(validateMissionCheckpoint(state, checkpoint!), true, "an untouched checkpoint must validate");
  assert.equal(getLatestMissionCheckpoint(state, "mission-1")?.id, checkpoint?.id);

  checkpointTask.result = { ...checkpointTask.result, summary: "tampered" };
  assert.equal(validateMissionCheckpoint(state, checkpoint!), false, "checkpoint validation must detect state/artifact tampering");

  assert.equal(classifyFailure(new Error("research provider returned 503"), checkpointTask).class, "transient");
  assert.equal(classifyFailure(new Error("SSRF blocked private IP"), checkpointTask).action, "block");
  assert.equal(classifyFailure(new Error("Task result verification failed: missing evidence"), checkpointTask).class, "verification");
  assert.equal(classifyFailure(new Error("customer quality gate rejected the deliverable"), { ...checkpointTask, kind: "content-generation" }).class, "quality");
  assert.equal(classifyFailure(new Error("invalid configuration"), checkpointTask).class, "input");
  assert.equal(classifyFailure(new Error("cancellation was not confirmed"), checkpointTask).retryable, false);

  const interrupted: AtlasTask = {
    ...baseTask(),
    id: "interrupted",
    status: "running",
    leaseOwner: "dead-worker",
    leaseToken: "stale-token",
    leaseExpiresAt: new Date(Date.now() - 1_000).toISOString(),
    result: undefined,
  };
  const recoveryState: AtlasState = { status: "running", schemaVersion: 2, revision: 0, missions: [], checkpoints: [], tasks: [interrupted], events: [] };
  new TaskEngine(recoveryState);
  assert.equal(interrupted.status, "pending", "expired running work must be returned to the scheduler after restart");
  assert.equal(interrupted.failureClass, "transient");
  assert.equal(interrupted.recoveryAction, "retry");
  assert.equal(interrupted.leaseToken, undefined, "stale lease credentials must be cleared during recovery");

  const capabilityViolation: AtlasTask = {
    ...baseTask(),
    id: "capability-violation",
    title: "Research task assigned to writer",
    status: "pending",
    assignedAgent: "writer",
    result: undefined,
    attempts: 0,
    maxAttempts: 1,
  };
  const capabilityState: AtlasState = {
    status: "idle",
    schemaVersion: 2,
    revision: 0,
    missions: [],
    checkpoints: [],
    tasks: [capabilityViolation],
    events: [],
  };
  const capabilityEngine = new TaskEngine(capabilityState);
  await assert.rejects(
    capabilityEngine.execute(capabilityViolation),
    /Agent capability policy blocked task kind research/,
  );
  assert.equal(capabilityViolation.status, "failed", "capability violations must fail closed");
  assert.equal(capabilityViolation.failureClass, "security", "capability violations are policy/security failures");
  assert.equal(capabilityViolation.recoveryAction, "block");
  assert.equal(capabilityViolation.attempts, 1);

  console.log("ATLAS reliability tests passed.");
}

void run().catch((error) => { console.error(error); process.exitCode = 1; });
