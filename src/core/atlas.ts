import type { AtlasEvent, AtlasState, AtlasTask, TaskPriority } from "./types";

export class AtlasCore {
  private state: AtlasState;

  constructor() {
    this.state = {
      status: "idle",
      tasks: [],
      events: [],
    };
  }

  getState(): AtlasState {
    return structuredClone(this.state);
  }

  setStatus(status: AtlasState["status"]): void {
    this.state.status = status;
  }

  createTask(
    title: string,
    description = "",
    priority: TaskPriority = "medium",
  ): AtlasTask {
    const now = new Date().toISOString();

    const task: AtlasTask = {
      id: crypto.randomUUID(),
      title,
      description,
      priority,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    this.state.tasks.push(task);

    this.emit("task.created", {
      taskId: task.id,
      title: task.title,
    });

    return structuredClone(task);
  }

  updateTask(
    id: string,
    updates: Partial<Pick<AtlasTask, "title" | "description" | "priority" | "status">>,
  ): AtlasTask | null {
    const task = this.state.tasks.find((item) => item.id === id);

    if (!task) {
      return null;
    }

    Object.assign(task, updates);
    task.updatedAt = new Date().toISOString();

    this.emit("task.updated", {
      taskId: task.id,
      updates,
    });

    return structuredClone(task);
  }

  emit(type: string, payload: Record<string, unknown> = {}): AtlasEvent {
    const event: AtlasEvent = {
      id: crypto.randomUUID(),
      type,
      timestamp: new Date().toISOString(),
      payload,
    };

    this.state.events.push(event);

    return structuredClone(event);
  }
}
