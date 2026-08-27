export type TaskPriority = "low" | "medium" | "high" | "critical";
export type AtlasStatus = "idle" | "running" | "error";

export type TaskStatus = "pending" | "running" | "completed" | "failed";

export type MissionStatus = "planned" | "running" | "blocked" | "completed" | "failed" | "cancelled";

export type AtlasTaskKind = "general" | "research" | "analysis" | "summarization" | "prospecting" | "client-research" | "qualification" | "content-generation" | "delivery";

export type AtlasWorkflowStage = "intake" | "research" | "analysis" | "production" | "quality" | "adversarial_review" | "verification" | "delivery";

export type AtlasAgentId = "orion" | "prospector" | "researcher" | "client-researcher" | "analyst" | "operator" | "writer";

export type MissionCheckpointStage = "brief_verified" | "research_verified" | "analysis_verified" | "draft_verified" | "quality_verified" | "adversarial_review_verified" | "delivery_verified";

export type FailureClass = "transient" | "tool" | "input" | "security" | "quality" | "verification" | "budget" | "terminal";

export type RecoveryAction = "retry" | "fallback" | "revise" | "replan" | "block" | "fail";

export interface ResourceUsage {
  modelCalls: number;
  toolCalls: number;
  externalRequests: number;
  retries: number;
  runtimeMs: number;
  estimatedCostUsd: number;
}

export interface MissionBudget {
  maxModelCalls: number;
  maxToolCalls: number;
  maxExternalRequests: number;
  maxRetries: number;
  maxRuntimeMs: number;
  maxEstimatedCostUsd: number;
}

export interface AtlasMission {
  id: string;
  title: string;
  objective: string;
  constraints: string[];
  successCriteria: string[];
  priority: TaskPriority;
  status: MissionStatus;
  budget?: MissionBudget;
  createdAt: string;
  updatedAt: string;
}

export interface AtlasCheckpoint {
  id: string;
  missionId: string;
  taskId: string;
  stage: MissionCheckpointStage;
  createdAt: string;
  stateRevision: number;
  stateHash: string;
  artifactRefs: string[];
  evidenceRefs: number[];
}

export interface AtlasTask {
  id: string;
  missionId?: string;
  parentTaskId?: string;
  dependsOnTaskIds?: string[];
  workflowStage?: AtlasWorkflowStage;
  title: string;
  description?: string;
  kind?: AtlasTaskKind;
  assignedAgent?: AtlasAgentId;
  priority: TaskPriority;
  status: TaskStatus;
  input?: Record<string, unknown>;
  result?: Record<string, unknown>;
  resourceUsage?: ResourceUsage;
  cumulativeResourceUsage?: ResourceUsage;
  attempts?: number;
  maxAttempts?: number;
  nextAttemptAt?: string;
  leaseOwner?: string;
  leaseToken?: string;
  leaseExpiresAt?: string;
  failureClass?: FailureClass;
  recoveryAction?: RecoveryAction;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AtlasEvent {
  id: string;
  type: string;
  timestamp: string;
  payload?: Record<string, unknown>;
}

export interface AtlasState {
  status: AtlasStatus;
  schemaVersion?: number;
  revision?: number;
  missions?: AtlasMission[];
  checkpoints?: AtlasCheckpoint[];
  tasks: AtlasTask[];
  events: AtlasEvent[];
}

export interface AtlasKnowledgeRecord {
  id: string;
  scope: "client" | "project" | "global";
  scopeId: string;
  claim: string;
  evidenceRefs: number[];
  sourceRefs: string[];
  authoritative: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AtlasWorkingContext {
  missionId: string;
  objective: string;
  constraints: string[];
  successCriteria: string[];
  goalLineage: string[];
  authoritativeEvidenceRefs: number[];
  decisions: string[];
  unresolvedQuestions: string[];
  recentResults: string[];
}

export interface AtlasContextSnapshot extends AtlasWorkingContext {
  compacted: boolean;
  retainedKnowledgeIds: string[];
}
