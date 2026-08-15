import type { AtlasState, AtlasTask } from "./types";
import { routeTask } from "./router";
import { agentRegistry } from "../agents";
import { logger } from "../lib/logger";
import { createFollowUpTask, planFollowUp } from "./decision-engine";
import { verifyTaskResult } from "./verifier";
import { ATLAS_CONFIG } from "./config";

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
      this.emit("task.routed", { taskId: task.id, agentId });
      logger.info("Task routed", { taskId: task.id, agentId });

      const agent = agentRegistry.get(agentId);
      if (!agent) {
        throw new Error(`No agent registered for route: ${agentId}`);
      }

      this.emit("agent.started", { taskId: task.id, agentId });
      logger.info("Agent started", { taskId: task.id, agentId });

      await agent.run(task);

      const verification = verifyTaskResult(task);
      if (!verification.ok) {
        this.emit("task.verification_failed", {
          taskId: task.id,
          agentId,
          reason: verification.reason,
        });
        throw new Error(`Task result verification failed: ${verification.reason}`);
      }

      task.status = "completed";
      task.updatedAt = new Date().toISOString();

      this.emit("task.completed", { taskId: task.id, agentId });
      logger.info("Task completed", { taskId: task.id, agentId });

      const followUpPlan = planFollowUp(task.result);
      if (followUpPlan) {
        const followUpTask = createFollowUpTask(task, followUpPlan);
        if (this.state.tasks.length >= ATLAS_CONFIG.limits.maxTasks) {
          throw new Error(`Task limit reached: ${ATLAS_CONFIG.limits.maxTasks}`);
        }

        this.state.tasks.push(followUpTask);
        this.emit("task.followup_created", {
          sourceTaskId: task.id,
          followUpTaskId: followUpTask.id,
          action: followUpPlan.action,
          agentId: followUpPlan.assignedAgent,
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

      this.emit("task.failed", { taskId: task.id, error: message });
      logger.error("Task failed", { taskId: task.id, error: message });
      this.state.status = "error";
      throw error;
    }
  }

  private emit(type: string, payload: Record<string, unknown>): void {
    this.state.events.push({
      id: crypto.randomUUID(),
      type,
      timestamp: new Date().toISOString(),
      payload,
    });

    if (this.state.events.length > ATLAS_CONFIG.limits.maxEvents) {
      this.state.events.splice(
        0,
        this.state.events.length - ATLAS_CONFIG.limits.maxEvents,
      );
    }
  }
}
