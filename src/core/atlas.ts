import type {
  AtlasEvent,
  AtlasMission,
  AtlasState,
  AtlasTask,
  AtlasTaskKind,
  AtlasAgentId,
  TaskPriority,
  MissionStatus,
} from "./types";
import { TaskEngine } from "./task-engine";
import { loadState, saveState } from "../data/store";
import { ATLAS_CONFIG } from "./config";

export class AtlasCore {
  private state: AtlasState;
  private taskEngine: TaskEngine;

  constructor() {
    this.state = loadState();
    this.state.missions ??= [];
    this.taskEngine = new TaskEngine(this.state);
  }

  getState(): AtlasState {
    return structuredClone(this.state);
  }

  setStatus(status: AtlasState["status"]): void {
    this.state.status = status;
    this.persist();
  }

  createMission(
    title: string,
    objective: string,
    options: {
      constraints?: string[];
      successCriteria?: string[];
      priority?: TaskPriority;
    } = {},
  ): AtlasMission {
    const normalizedTitle = title.trim();
    const normalizedObjective = objective.trim();

    if (!normalizedTitle || !normalizedObjective) {
      throw new Error("Mission title and objective are required");
    }

    const now = new Date().toISOString();
    const mission: AtlasMission = {
      id: crypto.randomUUID(),
      title: normalizedTitle,
      objective: normalizedObjective,
      constraints: options.constraints ?? [],
      successCriteria: options.successCriteria ?? [],
      priority: options.priority ?? "medium",
      status: "planned",
      createdAt: now,
      updatedAt: now,
    };

    this.state.missions!.push(mission);
    this.emit("mission.created", {
      missionId: mission.id,
      title: mission.title,
    });
    this.persist();

    return structuredClone(mission);
  }

  updateMissionStatus(id: string, status: MissionStatus): AtlasMission | null {
    const mission = this.state.missions?.find((item) => item.id === id);
    if (!mission) return null;

    mission.status = status;
    mission.updatedAt = new Date().toISOString();
    this.emit("mission.status_changed", {
      missionId: id,
      status,
    });
    this.persist();

    return structuredClone(mission);
  }

  createTask(
    title: string,
    description = "",
    priority: TaskPriority = "medium",
    options: {
      missionId?: string;
      kind?: AtlasTaskKind;
      assignedAgent?: AtlasAgentId;
      input?: Record<string, unknown>;
      maxAttempts?: number;
    } = {},
  ): AtlasTask {
    const normalizedTitle = title.trim();
    if (!normalizedTitle) throw new Error("Task title is required");

    if (this.state.tasks.length >= ATLAS_CONFIG.limits.maxTasks) {
      throw new Error(`Task limit reached: ${ATLAS_CONFIG.limits.maxTasks}`);
    }

    if (options.missionId && !this.state.missions?.some((item) => item.id === options.missionId)) {
      throw new Error(`Mission not found: ${options.missionId}`);
    }

    const now = new Date().toISOString();
    const task: AtlasTask = {
      id: crypto.randomUUID(),
      missionId: options.missionId,
      title: normalizedTitle,
      description,
      priority,
      status: "pending",
      kind: options.kind,
      assignedAgent: options.assignedAgent,
      input: options.input,
      attempts: 0,
      maxAttempts: Math.max(1, options.maxAttempts ?? ATLAS_CONFIG.limits.defaultMaxTaskAttempts),
      createdAt: now,
      updatedAt: now,
    };

    this.state.tasks.push(task);

    this.emit("task.created", {
      taskId: task.id,
      missionId: task.missionId,
      title: task.title,
    });

    this.persist();

    return structuredClone(task);
  }

  async executeTask(task: AtlasTask): Promise<AtlasTask> {
    const storedTask = this.state.tasks.find((item) => item.id === task.id);

    if (!storedTask) {
      throw new Error(`Task not found: ${task.id}`);
    }

    await this.taskEngine.execute(storedTask);

    this.persist();

    return structuredClone(storedTask);
  }

  updateTask(
    id: string,
    updates: Partial<
      Pick<
        AtlasTask,
        "title" | "description" | "priority" | "status"
      >
    >,
  ): AtlasTask | null {
    const task = this.state.tasks.find(
      (item) => item.id === id,
    );

    if (!task) {
      return null;
    }

    Object.assign(task, updates);
    task.updatedAt = new Date().toISOString();

    this.emit("task.updated", {
      taskId: task.id,
      updates,
    });

    this.persist();

    return structuredClone(task);
  }

  async runPendingTasks(limit = 10): Promise<AtlasTask[]> {
    const { TaskScheduler } = await import("./scheduler");
    const scheduler = new TaskScheduler(this, {
      maxTasksPerCycle: limit,
    });

    return scheduler.runCycle();
  }

  emit(
    type: string,
    payload: Record<string, unknown> = {},
  ): AtlasEvent {
    const event: AtlasEvent = {
      id: crypto.randomUUID(),
      type,
      timestamp: new Date().toISOString(),
      payload,
    };

    this.state.events.push(event);
    if (this.state.events.length > ATLAS_CONFIG.limits.maxEvents) {
      this.state.events.splice(
        0,
        this.state.events.length - ATLAS_CONFIG.limits.maxEvents,
      );
    }
    this.persist();

    return structuredClone(event);
  }

  private persist(): void {
    saveState(this.state);
  }
}
