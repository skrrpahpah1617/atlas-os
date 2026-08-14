import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { getProspect } from "../prospects/store";
import { qualifyProspect } from "../qualification/scorer";

export const analystAgent: AtlasAgent = {
  id: "analyst",
  name: "Analyst",
  description:
    "Evaluates prospects, identifies commercial fit, and prioritizes opportunities.",
  capabilities: [
    "analysis",
    "comparison",
    "qualification",
    "scoring",
    "evaluation",
  ],

  async run(task: AtlasTask): Promise<void> {
    console.log(`[analyst] Starting task: ${task.id}`);

    const prospectId =
      typeof task.input?.prospectId === "string"
        ? task.input.prospectId
        : undefined;

    if (!prospectId) {
      throw new Error("Analyst requires input.prospectId");
    }

    const prospect = getProspect(prospectId);

    if (!prospect) {
      throw new Error(`Prospect not found: ${prospectId}`);
    }

    const qualification = qualifyProspect(prospect);

    task.result = {
      agent: "analyst",
      status: "completed",
      objective: task.title,
      prospectId,
      qualification,
      summary: qualification.qualified
        ? "Prospect qualified for further research and outreach."
        : "Prospect did not meet the current qualification threshold.",
      completedAt: new Date().toISOString(),
    };

    console.log(
      `[analyst] ${prospect.companyName}: ${qualification.score}/100`,
    );

    console.log(`[analyst] Completed task: ${task.id}`);
  },
};
