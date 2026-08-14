export type TaskPriority = "low" | "medium" | "high" | "critical";
export type AtlasStatus = "idle" | "running" | "error";

export type TaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed";

export type AtlasTaskKind =
  | "general"
  | "research"
  | "analysis"
  | "summarization"
  | "prospecting"
  | "client-research"
  | "qualification"
  | "delivery";

export type AtlasAgentId =
  | "orion"
  | "prospector"
  | "researcher"
  | "analyst"
  | "operator";

export interface AtlasTask {
  id: string;
  title: string;
  description?: string;
  kind?: AtlasTaskKind;
  assignedAgent?: AtlasAgentId;
  priority: TaskPriority;
  status: TaskStatus;
  input?: Record<string, unknown>;
  result?: Record<string, unknown>;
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
  tasks: AtlasTask[];
  events: AtlasEvent[];
}
