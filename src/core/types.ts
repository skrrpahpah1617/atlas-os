export type TaskPriority = "low" | "medium" | "high" | "critical";
export type AtlasStatus = "idle" | "running" | "error";

export type TaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed";

export type MissionStatus =
  | "planned"
  | "running"
  | "blocked"
  | "completed"
  | "failed"
  | "cancelled";

export type AtlasTaskKind =
  | "general"
  | "research"
  | "analysis"
  | "summarization"
  | "prospecting"
  | "client-research"
  | "qualification"
  | "content-generation"
  | "delivery";

export type AtlasAgentId =
  | "orion"
  | "prospector"
  | "researcher"
  | "analyst"
  | "operator"
  | "writer";

export interface AtlasMissionContext {
  prospectId?: string;
  clientCompany?: string;
}

export interface AtlasMission {
  id: string;
  title: string;
  objective: string;
  constraints: string[];
  successCriteria: string[];
  priority: TaskPriority;
  status: MissionStatus;
  context?: AtlasMissionContext;
  createdAt: string;
  updatedAt: string;
}

export interface AtlasTask {
  id: string;
  missionId?: string;
  title: string;
  description?: string;
  kind?: AtlasTaskKind;
  assignedAgent?: AtlasAgentId;
  priority: TaskPriority;
  status: TaskStatus;
  input?: Record<string, unknown>;
  result?: Record<string, unknown>;
  attempts?: number;
  maxAttempts?: number;
  nextAttemptAt?: string;
  leaseOwner?: string;
  leaseExpiresAt?: string;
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
  tasks: AtlasTask[];
  events: AtlasEvent[];
}
