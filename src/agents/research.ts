import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";

export const researchAgent: AtlasAgent = {
  id: "researcher",
  name: "Researcher",
  description: "Collects, analyzes, and structures information for ATLAS.",
  capabilities: [
    "research",
    "information-analysis",
    "summarization",
  ],

  async run(task: AtlasTask): Promise<void> {
    console.log(`[researcher] Starting task: ${task.id}`);
    console.log(`[researcher] Objective: ${task.title}`);

    const description = task.description ?? "";

    task.result = {
      agent: "researcher",
      status: "completed",
      objective: task.title,
      input: description,
      findings: [
        "Research task received successfully.",
        "Task was classified and processed by the Researcher agent.",
      ],
      summary: `Research completed for: ${task.title}`,
      completedAt: new Date().toISOString(),
    };

    console.log(`[researcher] Completed task: ${task.id}`);
  },
};
