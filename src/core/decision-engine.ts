import type { AtlasAgentId, AtlasTask, AtlasTaskKind, AtlasWorkflowStage, TaskPriority } from "./types";

export type NextAction = "research" | "outreach" | "monitor" | "reject";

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

export function planFollowUp(result?: Record<string, unknown>): FollowUpPlan | null {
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
      assignedAgent: "researcher",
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

export function createFollowUpTask(sourceTask: AtlasTask, plan: FollowUpPlan): AtlasTask {
  const now = new Date().toISOString();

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
    },
    createdAt: now,
    updatedAt: now,
  };
}
