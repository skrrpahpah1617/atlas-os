import type { AtlasAgent } from "./registry";
import type { AtlasProjectBrief } from "../core/brief";
import type { AtlasTask } from "../core/types";
import { validateProjectBrief } from "../core/brief";
import { getProspect, saveProspect } from "../prospects/store";
import { qualifyProspect } from "../qualification/scorer";
import { createConfiguredLlmClient } from "../tools/llm/client";

function parseBrief(task: AtlasTask): AtlasProjectBrief | undefined {
  const validation = validateProjectBrief(task.input?.brief);
  return validation.valid ? validation.brief : undefined;
}

function evidencePackage(task: AtlasTask): Array<{ source?: unknown; observation?: unknown; relevance?: unknown }> {
  const research = task.input?.research;
  if (!research || typeof research !== "object") return [];
  const evidence = (research as { evidence?: unknown }).evidence;
  if (!Array.isArray(evidence)) return [];
  return evidence.filter((item): item is { source?: unknown; observation?: unknown; relevance?: unknown } => Boolean(item) && typeof item === "object");
}

async function runBriefAnalysis(task: AtlasTask, brief: AtlasProjectBrief, signal?: AbortSignal): Promise<void> {
  const evidence = evidencePackage(task);
  if (evidence.length === 0) throw new Error("Brief analysis requires verified research evidence");

  const client = createConfiguredLlmClient();
  const evidenceText = evidence.map((item, index) => [
    `Evidence ${index + 1}`,
    `Source: ${String(item.source ?? "unknown")}`,
    `Observation: ${String(item.observation ?? "")}`,
    `Relevance: ${String(item.relevance ?? "")}`,
  ].join("\n")).join("\n\n");

  const analysis = await client.complete([
    { role: "system", content: "You are ATLAS's research analyst. Synthesize only the supplied verified evidence for the supplied project brief. Do not introduce facts that are absent from the evidence. Separate evidence-backed conclusions from uncertainty. Identify the strongest findings, implications for the deliverable, contradictions or gaps, and practical recommendations. Every factual claim must be traceable to one or more supplied evidence sources. Do not invent statistics, quotes, market claims, company facts, or citations." },
    { role: "user", content: `PROJECT BRIEF:\nProject: ${brief.projectName}\nObjective: ${brief.objective}\nAudience: ${brief.audience ?? "Not specified"}\nDeliverable: ${brief.deliverableType}\nRequirements: ${brief.requirements.join("; ")}\nConstraints: ${brief.constraints.join("; ")}\nSuccess criteria: ${brief.successCriteria.join("; ")}\n\nVERIFIED EVIDENCE:\n${evidenceText}\n\nProduce an evidence-grounded analysis package for the writer. Include: key findings, implications, uncertainties/gaps, and recommendations. Cite evidence items inline as [Evidence N].` },
  ], signal);

  const referencedEvidence = [...analysis.matchAll(/\[Evidence\s+(\d+)\]/gi)].map((match) => Number(match[1])).filter((index) => Number.isInteger(index) && index >= 1 && index <= evidence.length);
  const uniqueReferences = [...new Set(referencedEvidence)];
  if (uniqueReferences.length === 0) throw new Error("Brief analysis did not reference any supplied evidence");

  task.result = {
    agent: "analyst",
    status: "completed",
    objective: task.title,
    analysisType: "project-brief",
    projectName: brief.projectName,
    analysis,
    evidenceUsed: uniqueReferences.map((index) => evidence[index - 1]),
    evidenceCount: uniqueReferences.length,
    successCriteriaMet: ["analysis verified"],
    summary: `Synthesized ${uniqueReferences.length} verified evidence item(s) into a writer-ready analysis for ${brief.projectName}.`,
    completedAt: new Date().toISOString(),
  };
}

export const analystAgent: AtlasAgent = {
  id: "analyst",
  name: "Analyst",
  description: "Evaluates prospects and synthesizes verified research into decision-ready analysis.",
  capabilities: ["analysis", "comparison", "qualification", "scoring", "evaluation", "decisioning", "brief-analysis"],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    const brief = parseBrief(task);
    if (brief) {
      await runBriefAnalysis(task, brief, signal);
      return;
    }

    const prospectId = typeof task.input?.prospectId === "string" ? task.input.prospectId : undefined;
    if (!prospectId) throw new Error("Analyst requires input.prospectId or a validated input.brief");
    const prospect = getProspect(prospectId);
    if (!prospect) throw new Error(`Prospect not found: ${prospectId}`);

    const qualification = qualifyProspect(prospect);
    const action = qualification.decision.action;
    const status = action === "outreach" ? "qualified" : action === "reject" ? "rejected" : action === "research" ? "researching" : "new";
    saveProspect({ ...prospect, score: qualification.score, priority: qualification.score >= 85 ? "high" : qualification.score >= 70 ? "medium" : "low", status, updatedAt: new Date().toISOString() });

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
