import type { AtlasState, AtlasTask } from "./types";
import { routeTask } from "./router";

export class TaskEngine {
  constructor(private state: AtlasState) {}

  async execute(task: AtlasTask): Promise<void> {
    task.status = "running";
    task.updatedAt = new Date().toISOString();

    try {
      await routeTask(task);

      task.status = "completed";
      task.updatedAt = new Date().toISOString();

      this.state.events.push({
        id: `event-${Date.now()}`,
        type: "task.completed",
        timestamp: new Date().toISOString(),
        payload: { taskId: task.id },
      });
    } catch (error) {
      task.status = "failed";
      task.updatedAt = new Date().toISOString();

      this.state.events.push({
        id: `event-${Date.now()}`,
        type: "task.failed",
        timestamp: new Date().toISOString(),
        payload: {
          taskId: task.id,
          error: error instanceof Error ? error.message : String(error),
        },
      });

      throw error;
    }
  }
}
