import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";

export const researchAgent: AtlasAgent = {
  id: "research",
  name: "Research Agent",
  description: "Collects, analyzes, and structures information for ATLAS.",
  capabilities: [
    "research",
    "information-analysis",
    "summarization",
  ],

  async run(task: AtlasTask): Promise<void> {
    console.log(`[research] Processing task: ${task.id}`);
  },
};
