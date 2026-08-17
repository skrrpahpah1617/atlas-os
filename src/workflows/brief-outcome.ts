import type { AtlasProjectBrief } from "../core/brief";
import { validateProjectBrief } from "../core/brief";
import { AtlasCore } from "../core/atlas";
import type { AtlasTask } from "../core/types";
import { verifyTaskResult } from "../core/verifier";

export interface BriefOutcomeResult {
  missionId: string;
  researchTask: AtlasTask;
  analysisTask: AtlasTask;
  writerTask: AtlasTask;
  deliverable: string;
}

async function executeCreatedTask(atlas: AtlasCore, task: AtlasTask): Promise<AtlasTask> {
  const workerId = `outcome-${crypto.randomUUID()}`;
  const claimed = atlas.claimTask(task.id, workerId);
  if (!claimed) throw new Error(`Outcome task could not be claimed: ${task.id}`);
  await atlas.executeTask(claimed, workerId);
  const completed = atlas.getState().tasks.find((item) => item.id === task.id);
  if (!completed) throw new Error(`Outcome task disappeared during execution: ${task.id}`);
  if (completed.status !== "completed") throw new Error(`Outcome task did not complete: ${task.id}`);
  const verification = verifyTaskResult(completed);
  if (!verification.ok) throw new Error(`Outcome task verification failed: ${verification.reason}`);
  return completed;
}

export async function runBriefOutcomeWorkflow(input: unknown, atlas: AtlasCore = new AtlasCore()): Promise<BriefOutcomeResult> {
  const validation = validateProjectBrief(input);
  if (!validation.valid || !validation.brief) throw new Error(`Invalid project brief: ${validation.errors.join("; ")}`);
  const brief: AtlasProjectBrief = validation.brief;
  const mission = atlas.createMission(brief.projectName, brief.objective, {
    constraints: brief.constraints,
    successCriteria: ["research verified", "analysis verified", "client deliverable produced"],
    priority: "medium",
  });
  atlas.updateMissionStatus(mission.id, "running");

  try {
    const researchTask = atlas.createTask(`Research brief: ${brief.projectName}`, `Collect evidence required to complete the project brief: ${brief.objective}`, "high", {
      missionId: mission.id, kind: "research", assignedAgent: "researcher", input: { brief }, maxAttempts: 1,
    });
    const completedResearch = await executeCreatedTask(atlas, researchTask);
    if (!completedResearch.result || Number(completedResearch.result.evidenceAdded ?? 0) < 1) throw new Error("Research stage did not produce verified evidence");

    const analysisTask = atlas.createTask(`Analyze research: ${brief.projectName}`, `Synthesize verified research into a decision-ready analysis for the requested ${brief.deliverableType}.`, "high", {
      missionId: mission.id, kind: "analysis", assignedAgent: "analyst", input: { brief, research: completedResearch.result }, maxAttempts: 1,
    });
    const completedAnalysis = await executeCreatedTask(atlas, analysisTask);
    if (!completedAnalysis.result || Number(completedAnalysis.result.evidenceCount ?? 0) < 1 || typeof completedAnalysis.result.analysis !== "string") throw new Error("Analysis stage did not produce verified synthesis");

    const writerTask = atlas.createTask(`Produce deliverable: ${brief.projectName}`, `Produce the requested ${brief.deliverableType} from the client brief, verified research, and verified analysis.`, "high", {
      missionId: mission.id,
      kind: "content-generation",
      assignedAgent: "writer",
      input: { brief, research: completedResearch.result, analysis: completedAnalysis.result, tone: brief.tone, deliverableType: brief.deliverableType },
      maxAttempts: 1,
    });
    const completedWriter = await executeCreatedTask(atlas, writerTask);
    const deliverable = completedWriter.result?.content;
    if (typeof deliverable !== "string" || deliverable.trim().length < 100) throw new Error("Writer stage did not produce a usable deliverable");

    atlas.updateMissionStatus(mission.id, "completed");
    return { missionId: mission.id, researchTask: completedResearch, analysisTask: completedAnalysis, writerTask: completedWriter, deliverable };
  } catch (error) {
    const currentMission = atlas.getState().missions?.find((item) => item.id === mission.id);
    if (currentMission?.status === "running") atlas.updateMissionStatus(mission.id, "failed");
    throw error;
  }
}
