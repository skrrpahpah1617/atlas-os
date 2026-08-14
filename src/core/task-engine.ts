import type { AtlasState, AtlasTask } from "./types";
import { routeTask } from "./router";
import { agentRegistry } from "../agents";
import { logger } from "../lib/logger";
import { createFollowUpTask, planFollowUp } from "./decision-engine";

export class TaskEngine {
  constructor(private state: AtlasState) {}

  async execute(task: AtlasTask): Promise<void> {
    task.status = "running";
    task.updatedAt = new Date().toISOString();
    this.state.status = "running";

    logger.info("Task started", { taskId: task.id, title: task.title });

    try {
      const agentId = task.assignedAgent ?? routeTask(task);
      task.assignedAgent = agentId;

      this.state.events.push({
        id: crypto.randomUUID(),
        type: "task.routed",
        timestamp: new Date().toISOString(),
        payload: { taskId: task.id, agentId },
      });
      logger.info("Task routed", { taskId: task.id, agentId });

      const agent = agentRegistry.get(agentId);
      if (!agent) {
        throw new Error(`No agent registered for route: ${agentId}`);
      }

      this.state.events.push({
        id: crypto.randomUUID(),
        type: "agent.started",
        timestamp: new Date().toISOString(),
        payload: { taskId: task.id, agentId },
      });
      logger.info("Agent started", { taskId: task.id, agentId });

      await agent.run(task);

      task.status = "completed";
      task.updatedAt = new Date().toISOString();

      this.state.events.push({
        id: crypto.randomUUID(),
        type: "task.completed",
        timestamp: new Date().toISOString(),
        payload: { taskId: task.id, agentId },
      });
      logger.info("Task completed", { taskId: task.id, agentId });

      const followUpPlan = planFollowUp(task.result);
      if (followUpPlan) {
        const followUpTask = createFollowUpTask(task, followUpPlan);
        this.state.tasks.push(followUpTask);
        this.state.events.push({
          id: crypto.randomUUID(),
          type: "task.followup_created",
          timestamp: new Date().toISOString(),
          payload: {
            sourceTaskId: task.id,
            followUpTaskId: followUpTask.id,
            action: followUpPlan.action,
            agentId: followUpPlan.assignedAgent,
          },
        });
        logger.info("Follow-up task created", {
          sourceTaskId: task.id,
          followUpTaskId: followUpTask.id,
          action: followUpPlan.action,
        });
      }

      this.state.status = "idle";
    } catch (error) {
      task.status = "failed";
      task.updatedAt = new Date().toISOString();
      const message = error instanceof Error ? error.message : String(error);

      this.state.events.push({
        id: crypto.randomUUID(),
        type: "task.failed",
        timestamp: new Date().toISOString(),
        payload: { taskId: task.id, error: message },
      });
      logger.error("Task failed", { taskId: task.id, error: message });
      this.state.status = "error";
      throw error;
    }
  }
}
