import type { AtlasProjectBrief } from "../core/brief";
import { validateProjectBrief } from "../core/brief";
import { AtlasCore } from "../core/atlas";
import type { AtlasTask } from "../core/types";
import { renderDeliveryContent, type DeliveryArtifact } from "../core/delivery";
import { verifyTaskResult } from "../core/verifier";
import { evaluateDeliverable, type DeliverableQualityReport } from "../core/quality-gate";

export interface BriefOutcomeResult {
  missionId: string;
  researchTask: AtlasTask;
  analysisTask: AtlasTask;
  writerTask: AtlasTask;
  qualityReports: DeliverableQualityReport[];
  deliveryTask: AtlasTask;
  deliverable: string;
  artifact: DeliveryArtifact;
}

const MAX_QUALITY_REVISIONS = 2;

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
    successCriteria: [
      "research verified",
      "analysis verified",
      "client deliverable produced",
      "customer quality verified",
      "delivery artifact produced",
    ],
    priority: "medium",
  });
  atlas.updateMissionStatus(mission.id, "running");

  try {
    const researchTask = atlas.createTask(`Research brief: ${brief.projectName}`, `Collect evidence required to complete the project brief: ${brief.objective}`, "high", {
      missionId: mission.id, kind: "research", assignedAgent: "researcher", input: { brief }, maxAttempts: 1,
    });
    const completedResearch = await executeCreatedTask(atlas, researchTask);
    if (!completedResearch.result || Number(completedResearch.result.evidenceAdded ?? 0) < 1) throw new Error("Research stage did not produce verified evidence");

    const analysisTask = atlas.createTask(`Analyze research: ${brief.projectName}`, `Synthesize the verified research into findings for the ${brief.deliverableType}.`, "high", {
      missionId: mission.id, kind: "analysis", assignedAgent: "analyst", input: { brief, research: completedResearch.result }, maxAttempts: 1,
    });
    const completedAnalysis = await executeCreatedTask(atlas, analysisTask);

    const writerResearch = { ...completedResearch.result, analysis: completedAnalysis.result };
    let writerTask = atlas.createTask(`Produce deliverable: ${brief.projectName}`, `Produce the requested ${brief.deliverableType} from the client brief, verified research, and evidence-backed analysis.`, "high", {
      missionId: mission.id, kind: "content-generation", assignedAgent: "writer",
      input: { brief, research: writerResearch, analysis: completedAnalysis.result, tone: brief.tone, deliverableType: brief.deliverableType }, maxAttempts: 1,
    });
    let completedWriter = await executeCreatedTask(atlas, writerTask);
    let deliverable = completedWriter.result?.content;
    if (typeof deliverable !== "string" || deliverable.trim().length < 100) throw new Error("Writer stage did not produce a usable deliverable");

    const qualityReports: DeliverableQualityReport[] = [];
    for (let revisionAttempt = 0; revisionAttempt <= MAX_QUALITY_REVISIONS; revisionAttempt += 1) {
      const qualityContent = renderDeliveryContent(brief.projectName, brief.deliverableType, deliverable);
      const report = evaluateDeliverable({
        brief,
        content: qualityContent,
        research: completedResearch.result as { evidence?: Array<{ source?: string; observation?: string; relevance?: string }> },
        analysis: completedAnalysis.result?.analysis as { summary: string; findings: string[]; evidenceReferences: number[]; evidenceCount: number },
        revisionAttempt,
      });
      qualityReports.push(report);
      atlas.emit("quality_gate.evaluated", {
        missionId: mission.id,
        writerTaskId: completedWriter.id,
        revisionAttempt,
        passed: report.passed,
        score: report.score,
        blockers: report.blockers,
        warnings: report.warnings,
      });

      if (report.passed) break;
      if (revisionAttempt === MAX_QUALITY_REVISIONS) {
        throw new Error(`Customer quality gate failed after ${MAX_QUALITY_REVISIONS} revision attempts: ${report.blockers.map((item) => item.message).join("; ")}`);
      }

      writerTask = atlas.createTask(`Revise deliverable: ${brief.projectName} (QA ${revisionAttempt + 1})`, `Revise the deliverable using independent customer-quality findings.`, "high", {
        missionId: mission.id,
        kind: "content-generation",
        assignedAgent: "writer",
        input: {
          brief,
          research: writerResearch,
          analysis: completedAnalysis.result,
          tone: brief.tone,
          deliverableType: brief.deliverableType,
          previousContent: deliverable,
          revisionInstructions: report.revisionInstructions,
          revisionAttempt: revisionAttempt + 1,
        },
        maxAttempts: 1,
      });
      completedWriter = await executeCreatedTask(atlas, writerTask);
      deliverable = completedWriter.result?.content;
      if (typeof deliverable !== "string" || deliverable.trim().length < 100) throw new Error("Revision writer did not produce a usable deliverable");
    }

    const finalQuality = qualityReports[qualityReports.length - 1];
    if (!finalQuality?.passed) throw new Error("Delivery is blocked because the final customer quality gate did not pass");

    const deliveryTask = atlas.createTask(`Package deliverable: ${brief.projectName}`, `Create a delivery-ready artifact for the verified ${brief.deliverableType}.`, "high", {
      missionId: mission.id, kind: "delivery", assignedAgent: "operator",
      input: {
        projectName: brief.projectName,
        deliverableType: brief.deliverableType,
        content: deliverable,
        qualityGate: finalQuality,
        brief,
        research: completedResearch.result,
        analysis: completedAnalysis.result?.analysis,
      },
      maxAttempts: 1,
    });
    const completedDelivery = await executeCreatedTask(atlas, deliveryTask);
    const artifact = completedDelivery.result?.artifact;
    if (!artifact || typeof artifact !== "object") throw new Error("Delivery stage did not produce an artifact");

    atlas.updateMissionStatus(mission.id, "completed");
    return { missionId: mission.id, researchTask: completedResearch, analysisTask: completedAnalysis, writerTask: completedWriter, qualityReports, deliveryTask: completedDelivery, deliverable, artifact: artifact as DeliveryArtifact };
  } catch (error) {
    const currentMission = atlas.getState().missions?.find((item) => item.id === mission.id);
    if (currentMission?.status === "running") atlas.updateMissionStatus(mission.id, "failed");
    throw error;
  }
}
