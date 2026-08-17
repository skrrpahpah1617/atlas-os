import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { getProspect, saveProspect } from "../prospects/store";
import { qualifyProspect } from "../qualification/scorer";
import { synthesizeEvidence } from "../core/analysis";

export const analystAgent: AtlasAgent = {
  id: "analyst",
  name: "Analyst",
  description: "Evaluates prospects and synthesizes verified project evidence.",
  capabilities: ["analysis", "comparison", "qualification", "scoring", "evaluation", "decisioning", "evidence-synthesis"],

  async run(task: AtlasTask): Promise<void> {
    if (task.kind === "analysis") {
      const research = task.input?.research;
      if (!research || typeof research !== "object") throw new Error("Analysis requires verified research");
      const evidence = Array.isArray((research as Record<string, unknown>).evidence)
        ? (research as Record<string, unknown>).evidence
        : [];
      const analysis = synthesizeEvidence(evidence as Array<{ source?: string; observation?: string; relevance?: string }>);
      task.result = {
        agent: "analyst",
        status: "completed",
        objective: task.title,
        analysis,
        evidenceCount: analysis.evidenceCount,
        evidenceReferences: analysis.evidenceReferences,
        successCriteriaMet: ["analysis verified"],
        summary: analysis.summary,
        completedAt: new Date().toISOString(),
      };
      return;
    }

    const prospectId = typeof task.input?.prospectId === "string" ? task.input.prospectId : undefined;
    if (!prospectId) throw new Error("Analyst requires input.prospectId");
    const prospect = getProspect(prospectId);
    if (!prospect) throw new Error(`Prospect not found: ${prospectId}`);

    const qualification = qualifyProspect(prospect);
    const action = qualification.decision.action;
    const status = action === "outreach" ? "qualified" : action === "reject" ? "rejected" : action === "research" ? "researching" : "new";
    saveProspect({
      ...prospect,
      score: qualification.score,
      priority: qualification.score >= 85 ? "high" : qualification.score >= 70 ? "medium" : "low",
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
      summary: qualification.qualified ? `Prospect qualified. Next action: ${action}.` : `Prospect not actively qualified. Next action: ${action}.`,
      completedAt: new Date().toISOString(),
    };
  },
};
