import type {
  AtlasEvent,
  AtlasState,
  AtlasTask,
  AtlasTaskKind,
  AtlasAgentId,
  TaskPriority,
} from "./types";
import { TaskEngine } from "./task-engine";
import { loadState, saveState } from "../data/store";
import { ATLAS_CONFIG } from "./config";

export class AtlasCore {
  private state: AtlasState;
  private taskEngine: TaskEngine;

  constructor() {
    this.state = loadState();
    this.taskEngine = new TaskEngine(this.state);
  }

  getState(): AtlasState {
    return structuredClone(this.state);
  }

  setStatus(status: AtlasState["status"]): void {
    this.state.status = status;
    this.persist();
  }

  createTask(
    title: string,
    description = "",
    priority: TaskPriority = "medium",
    options: {
      kind?: AtlasTaskKind;
      assignedAgent?: AtlasAgentId;
      input?: Record<string, unknown>;
    } = {},
  ): AtlasTask {
    if (this.state.tasks.length >= ATLAS_CONFIG.limits.maxTasks) {
      throw new Error(`Task limit reached: ${ATLAS_CONFIG.limits.maxTasks}`);
    }

    const now = new Date().toISOString();

    const task: AtlasTask = {
      id: crypto.randomUUID(),
      title,
      description,
      priority,
      status: "pending",
      kind: options.kind,
      assignedAgent: options.assignedAgent,
      input: options.input,
      createdAt: now,
      updatedAt: now,
    };

    this.state.tasks.push(task);

    this.emit("task.created", {
      taskId: task.id,
      title: task.title,
    });

    this.persist();

    return structuredClone(task);
  }

  async executeTask(task: AtlasTask): Promise<AtlasTask> {
    const storedTask = this.state.tasks.find(
      (item) => item.id === task.id,
    );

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
