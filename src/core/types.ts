export type AtlasStatus = "idle" | "running" | "paused" | "error";

export type TaskPriority = "low" | "medium" | "high" | "critical";

export interface AtlasTask {
  id: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  status: "pending" | "running" | "completed" | "failed";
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
