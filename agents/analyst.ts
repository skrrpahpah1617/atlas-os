import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { getProspect, saveProspect } from "../prospects/store";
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
    "decisioning",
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
    const action = qualification.decision.action;

    const status =
      action === "outreach"
        ? "qualified"
        : action === "reject"
          ? "rejected"
          : action === "research"
            ? "researching"
            : "new";

    saveProspect({
      ...prospect,
      score: qualification.score,
      priority:
        qualification.score >= 85
          ? "high"
          : qualification.score >= 70
            ? "medium"
            : "low",
      status,
      updatedAt: new Date().toISOString(),
    });

    task.result = {
      agent: "analyst",
      status: "completed",
      objective: task.title,
      prospectId,
      qualification,
      nextAction: action,
      researchRequired: action === "research",
      evidenceCount: prospect.evidence.length,
      summary: qualification.qualified
        ? `Prospect qualified. Next action: ${action}.`
        : `Prospect not actively qualified. Next action: ${action}.`,
      completedAt: new Date().toISOString(),
    };

    console.log(
      `[analyst] ${prospect.companyName}: ${qualification.score}/100 → ${action}`,
    );

    console.log(`[analyst] Completed task: ${task.id}`);
  },
};
