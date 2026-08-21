import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { researchAgent } from "./research";

export const clientResearcherAgent: AtlasAgent = {
  id: "client-researcher",
  name: "Client Researcher",
  description: "Performs client-specific research using the verified research capability while preserving a distinct governed role.",
  capabilities: ["client-research", "research", "information-analysis", "summarization", "prospect-research", "brief-research"],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    await researchAgent.run(task, signal);
    if (task.result && typeof task.result === "object") {
      task.result = { ...task.result, agent: "client-researcher" };
    }
  },
};
