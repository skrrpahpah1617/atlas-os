import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";

export const operatorAgent: AtlasAgent = {
  id: "operator",
  name: "Operator",
  description: "Executes operational tasks and coordinates delivery actions.",
  capabilities: [
    "execution",
    "delivery",
    "operations",
  ],

  async run(task: AtlasTask): Promise<void> {
    console.log(`[operator] Starting task: ${task.id}`);

    task.result = {
      agent: "operator",
      status: "completed",
      objective: task.title,
      input: task.description ?? "",
      actions: [],
      summary: `Operational task completed for: ${task.title}`,
      completedAt: new Date().toISOString(),
    };

    console.log(`[operator] Completed task: ${task.id}`);
  },
};
