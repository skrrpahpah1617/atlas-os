import { createHash } from "node:crypto";
import type { AtlasCheckpoint, AtlasState, AtlasTask, MissionCheckpointStage } from "./types";

const STAGES: MissionCheckpointStage[] = ["brief_verified", "research_verified", "analysis_verified", "draft_verified", "quality_verified", "adversarial_review_verified", "delivery_verified"];

function validStage(value: unknown): value is MissionCheckpointStage {
  return typeof value === "string" && STAGES.includes(value as MissionCheckpointStage);
}

function inferStage(task: AtlasTask): MissionCheckpointStage | undefined {
  const explicit = task.result?.checkpointStage;
  if (validStage(explicit) && task.result?.checkpointVerified === true) return explicit;
  if (task.kind === "research") return "research_verified";
  if (task.kind === "analysis") return "analysis_verified";
  if (task.kind === "content-generation") {
    const quality = task.result?.qualityGate;
    if (quality && typeof quality === "object" && (quality as { passed?: unknown }).passed === true) return "draft_verified";
  }
  if (task.kind === "delivery") {
    const quality = task.result?.qualityGate;
    if (quality && typeof quality === "object" && (quality as { passed?: unknown }).passed === true) return "delivery_verified";
  }
  return undefined;
}

function hashState(state: AtlasState, missionId: string, task: AtlasTask): string {
  const mission = state.missions?.find((item) => item.id === missionId);
  const stableMission = mission ? {
    id: mission.id,
    title: mission.title,
    objective: mission.objective,
    constraints: mission.constraints,
    successCriteria: mission.successCriteria,
    priority: mission.priority,
  } : null;
  const stable = { mission: stableMission, task: { id: task.id, kind: task.kind, result: task.result } };
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

export function createMissionCheckpoint(state: AtlasState, task: AtlasTask): AtlasCheckpoint | undefined {
  if (!task.missionId) return undefined;
  const stage = inferStage(task);
  if (!stage) return undefined;
  const existing = (state.checkpoints ?? []).find((item) => item.missionId === task.missionId && item.taskId === task.id && item.stage === stage);
  if (existing) return existing;
  const artifact = task.result?.artifact;
  const artifactRefs = Array.isArray(task.result?.artifactRefs) ? task.result.artifactRefs.filter((item): item is string => typeof item === "string") : [];
  if (artifact && typeof artifact === "object" && typeof (artifact as { filename?: unknown }).filename === "string") artifactRefs.push((artifact as { filename: string }).filename);
  const evidenceRefs = Array.isArray(task.result?.evidenceReferences) ? task.result.evidenceReferences.filter((item): item is number => typeof item === "number" && Number.isFinite(item)) : [];
  const checkpoint: AtlasCheckpoint = {
    id: crypto.randomUUID(),
    missionId: task.missionId,
    taskId: task.id,
    stage,
    createdAt: new Date().toISOString(),
    stateRevision: state.revision ?? 0,
    stateHash: hashState(state, task.missionId, task),
    artifactRefs,
    evidenceRefs,
  };
  state.checkpoints ??= [];
  state.checkpoints.push(checkpoint);
  return checkpoint;
}

export function getLatestMissionCheckpoint(state: AtlasState, missionId: string): AtlasCheckpoint | undefined {
  return (state.checkpoints ?? []).filter((item) => item.missionId === missionId).sort((a, b) => {
    const stage = STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage);
    return stage !== 0 ? stage : b.createdAt.localeCompare(a.createdAt);
  })[0];
}

export function validateMissionCheckpoint(state: AtlasState, checkpoint: AtlasCheckpoint): boolean {
  const task = state.tasks.find((item) => item.id === checkpoint.taskId);
  if (!state.missions?.some((item) => item.id === checkpoint.missionId)) return false;
  if (!task || task.missionId !== checkpoint.missionId || task.status !== "completed") return false;
  return hashState(state, checkpoint.missionId, task) === checkpoint.stateHash;
}
