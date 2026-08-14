import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";

export const orionAgent: AtlasAgent = {
  id: "orion",
  name: "Orion",
  description: "Primary strategic agent responsible for general reasoning and orchestration.",
  capabilities: [
    "orchestration",
    "planning",
    "general-reasoning",
    "task-decomposition",
  ],

  async run(task: AtlasTask): Promise<void> {
    console.log(`[orion] Starting task: ${task.id}`);

    task.result = {
      agent: "orion",
      status: "completed",
      objective: task.title,
      input: task.description ?? "",
      plan: [],
      summary: `Task received by Orion: ${task.title}`,
      completedAt: new Date().toISOString(),
    };

    console.log(`[orion] Completed task: ${task.id}`);
  },
};
