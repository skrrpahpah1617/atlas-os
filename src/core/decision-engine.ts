import type { AtlasAgentId, AtlasState, AtlasTask, AtlasTaskKind, AtlasWorkflowStage, TaskPriority } from "./types";

export type NextAction = "research" | "outreach" | "monitor" | "reject";

export const MAX_FOLLOW_UP_DEPTH = 3;

interface QualificationPayload {
  prospectId?: string;
  score?: number;
  qualified?: boolean;
  criteria?: { hasPotentialNeed?: boolean; hasEvidence?: boolean };
  recommendedAction?: string;
}

export interface FollowUpPlan {
  action: NextAction;
  title: string;
  description: string;
  kind: AtlasTaskKind;
  assignedAgent: AtlasAgentId;
  priority: TaskPriority;
  workflowStage: AtlasWorkflowStage;
}

function getFollowUpDepth(task?: AtlasTask): number {
  const value = task?.input?.followUpDepth;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

export function planFollowUp(result?: Record<string, unknown>, sourceTask?: AtlasTask): FollowUpPlan | null {
  if (sourceTask && getFollowUpDepth(sourceTask) >= MAX_FOLLOW_UP_DEPTH) return null;

  const qualification = result?.qualification as QualificationPayload | undefined;
  const prospectId = qualification?.prospectId;
  if (!prospectId) return null;

  const score = qualification.score ?? 0;
  const hasNeed = Boolean(qualification.criteria?.hasPotentialNeed);
  const hasEvidence = Boolean(qualification.criteria?.hasEvidence);

  if (qualification.qualified && hasNeed && hasEvidence && score >= 80) {
    return {
      action: "outreach",
      title: `Prepare outreach for prospect ${prospectId}`,
      description: "Prepare evidence-based personalized outreach for a high-confidence qualified prospect.",
      kind: "delivery",
      assignedAgent: "operator",
      priority: "high",
      workflowStage: "delivery",
    };
  }

  if (score >= 60 && hasEvidence) {
    return {
      action: "research",
      title: `Research prospect ${prospectId}`,
      description: "Research the prospect further to establish a specific commercial need before outreach.",
      kind: "client-research",
      assignedAgent: "client-researcher",
      priority: "medium",
      workflowStage: "research",
    };
  }

  return {
    action: "monitor",
    title: `Monitor prospect ${prospectId}`,
    description: "Keep the prospect in the pipeline without initiating outreach until stronger evidence is available.",
    kind: "qualification",
    assignedAgent: "analyst",
    priority: "low",
    workflowStage: "intake",
  };
}

export function hasExistingFollowUp(state: AtlasState, sourceTask: AtlasTask): boolean {
  return state.tasks.some((candidate) => {
    if (candidate.status === "failed") return false;
    if (candidate.parentTaskId === sourceTask.id) return true;
    return candidate.input?.sourceTaskId === sourceTask.id;
  });
}

export function createFollowUpTask(sourceTask: AtlasTask, plan: FollowUpPlan): AtlasTask {
  const now = new Date().toISOString();
  const followUpDepth = getFollowUpDepth(sourceTask) + 1;

  return {
    id: crypto.randomUUID(),
    missionId: sourceTask.missionId,
    parentTaskId: sourceTask.id,
    workflowStage: plan.workflowStage,
    title: plan.title,
    description: plan.description,
    priority: plan.priority,
    status: "pending",
    kind: plan.kind,
    assignedAgent: plan.assignedAgent,
    input: {
      prospectId: (sourceTask.result?.qualification as QualificationPayload | undefined)?.prospectId,
      sourceTaskId: sourceTask.id,
      action: plan.action,
      followUpDepth,
    },
    createdAt: now,
    updatedAt: now,
  };
}
