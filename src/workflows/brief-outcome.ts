import type { AtlasProjectBrief } from "../core/brief";
import { validateProjectBrief } from "../core/brief";
import { AtlasCore } from "../core/atlas";
import type { AtlasTask, AtlasAgentId } from "../core/types";
import type { DeliveryArtifact } from "../core/delivery";
import { evaluateDeliverable, type DeliverableQualityReport } from "../core/quality-gate";
import { reviewAsCustomer, type CustomerReviewReport } from "../core/customer-review";
import type { AnalysisPackage, EvidenceItem } from "../core/analysis";
import { verifyTaskResult } from "../core/verifier";

export interface BriefOutcomeResult { missionId: string; researchTask: AtlasTask; analysisTask: AtlasTask; writerTask: AtlasTask; deliveryTask: AtlasTask; deliverable: string; artifact: DeliveryArtifact; qualityGate: DeliverableQualityReport; customerReview: CustomerReviewReport; }

export interface BriefOutcomeOptions { researchAgentId?: AtlasAgentId; }

const MAX_REVISION_ATTEMPTS = 2;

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

interface ResearchRequirement { minimum: number; independent: boolean; }

function requiredResearchSources(brief: AtlasProjectBrief): ResearchRequirement {
  const text = [...brief.requirements, ...brief.successCriteria].join(" ");
  const matches = [...text.matchAll(/at\s+least\s+(\d+)\s+(?:(independent|distinct|separate)\s+)?(?:(?:public|primary|credible)\s+)?(?:sources?|references?)/gi)];
  return { minimum: matches.reduce((minimum, match) => Math.max(minimum, Number(match[1])), 1), independent: matches.some((match) => Boolean(match[2])) };
}

const COMMON_SECOND_LEVEL_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "co.jp", "ne.jp", "or.jp", "com.au", "net.au", "org.au",
  "com.br", "com.cn", "com.hk", "com.sg", "co.in", "co.nz", "co.za",
]);

export function canonicalSourceIdentity(url: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    if (!hostname) return "";
    const labels = hostname.split(".").filter(Boolean);
    if (labels.length <= 2) return labels.join(".");
    if (labels[labels.length - 2] && labels[labels.length - 1]) {
      const suffix = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
      if (COMMON_SECOND_LEVEL_SUFFIXES.has(suffix) && labels.length >= 3) return labels.slice(-3).join(".");
    }
    return labels.slice(-2).join(".");
  } catch {
    return "";
  }
}

function assertResearchSufficiency(brief: AtlasProjectBrief, research: AtlasTask): void {
  const requirement = requiredResearchSources(brief);
  const sources = Array.isArray(research.result?.sources) ? research.result.sources as Array<{ url?: unknown }> : [];
  const uniqueSources = new Set(sources.map((source) => typeof source.url === "string" ? source.url.trim() : "").filter(Boolean));
  const independentSources = new Set([...uniqueSources].map(canonicalSourceIdentity).filter(Boolean));
  const count = requirement.independent ? independentSources.size : uniqueSources.size;
  if (count < requirement.minimum) {
    const unit = requirement.independent ? "independent source domain(s)" : "distinct source(s)";
    throw new Error(`Research evidence is insufficient for the brief: requires at least ${requirement.minimum} ${unit}, but only ${count} usable source(s) were verified`);
  }
}

function qualityReport(brief: AtlasProjectBrief, writer: AtlasTask, research: AtlasTask, analysis: AtlasTask, revisionAttempt: number): DeliverableQualityReport {
  const content = writer.result?.content;
  if (typeof content !== "string") throw new Error("Quality gate cannot evaluate a missing writer output");
  const evidence = Array.isArray(research.result?.evidence) ? research.result.evidence as EvidenceItem[] : [];
  const analysisPackage = analysis.result?.analysis as AnalysisPackage | undefined;
  if (!analysisPackage) throw new Error("Quality gate cannot evaluate a missing analysis package");
  return evaluateDeliverable({ brief, content, research: { evidence }, analysis: analysisPackage, revisionAttempt });
}

function applyCustomerReview(quality: DeliverableQualityReport, customerReview: CustomerReviewReport): DeliverableQualityReport {
  return { ...quality, passed: quality.passed && customerReview.passed, blockers: [...quality.blockers, ...customerReview.blockers.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))], warnings: [...quality.warnings, ...customerReview.warnings.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))], revisionInstructions: [...new Set([...quality.revisionInstructions, ...customerReview.revisionInstructions])], adversarialReview: customerReview };
}

function runCustomerReview(brief: AtlasProjectBrief, writer: AtlasTask, research: AtlasTask, analysis: AtlasTask, revisionAttempt: number): CustomerReviewReport {
  const content = writer.result?.content;
  if (typeof content !== "string") throw new Error("Customer review cannot evaluate a missing writer output");
  const evidence = Array.isArray(research.result?.evidence) ? research.result.evidence as EvidenceItem[] : [];
  const analysisPackage = analysis.result?.analysis as AnalysisPackage | undefined;
  if (!analysisPackage) throw new Error("Customer review cannot evaluate a missing analysis package");
  return reviewAsCustomer({ brief, content, evidence, analysis: analysisPackage, revisionAttempt });
}

export async function runBriefOutcomeWorkflow(input: unknown, atlas: AtlasCore = new AtlasCore(), options: BriefOutcomeOptions = {}): Promise<BriefOutcomeResult> {
  const validation = validateProjectBrief(input);
  if (!validation.valid || !validation.brief) throw new Error(`Invalid project brief: ${validation.errors.join("; ")}`);
  const brief: AtlasProjectBrief = validation.brief;
  const mission = atlas.createMission(brief.projectName, brief.objective, { constraints: brief.constraints, successCriteria: [...brief.successCriteria, "research verified", "analysis verified", "client deliverable produced", "customer quality verified", "delivery artifact produced"], priority: "medium" });
  atlas.updateMissionStatus(mission.id, "running");

  try {
    const researchTask = atlas.createTask(`Research brief: ${brief.projectName}`, `Collect evidence required to complete the project brief: ${brief.objective}`, "high", { missionId: mission.id, kind: "research", assignedAgent: options.researchAgentId ?? "researcher", input: { brief }, maxAttempts: 1 });
    const completedResearch = await executeCreatedTask(atlas, researchTask);
    if (!completedResearch.result || Number(completedResearch.result.evidenceAdded ?? 0) < 1) throw new Error("Research stage did not produce verified evidence");
    assertResearchSufficiency(brief, completedResearch);

    const analysisTask = atlas.createTask(`Analyze research: ${brief.projectName}`, `Synthesize the verified research into findings for the ${brief.deliverableType}.`, "high", { missionId: mission.id, kind: "analysis", assignedAgent: "analyst", input: { brief, research: completedResearch.result }, maxAttempts: 1 });
    const completedAnalysis = await executeCreatedTask(atlas, analysisTask);

    const writerResearch = { ...completedResearch.result, analysis: completedAnalysis.result };
    let writerTask = atlas.createTask(`Produce deliverable: ${brief.projectName}`, `Produce the requested ${brief.deliverableType} from the client brief, verified research, and evidence-backed analysis.`, "high", { missionId: mission.id, kind: "content-generation", assignedAgent: "writer", input: { brief, research: writerResearch, analysis: completedAnalysis.result, tone: brief.tone, deliverableType: brief.deliverableType, qualityReviewPending: true }, maxAttempts: 1 });
    let completedWriter = await executeCreatedTask(atlas, writerTask);
    let quality = qualityReport(brief, completedWriter, completedResearch, completedAnalysis, 0);
    let customerReview = runCustomerReview(brief, completedWriter, completedResearch, completedAnalysis, 0);
    quality = applyCustomerReview(quality, customerReview);
    atlas.emit("mission.quality_gate", { missionId: mission.id, taskId: completedWriter.id, passed: quality.passed, blockers: quality.blockers, warnings: quality.warnings, revisionAttempt: quality.revisionAttempt, adversarialReview: customerReview });

    for (let revisionAttempt = 1; !quality.passed && revisionAttempt <= MAX_REVISION_ATTEMPTS; revisionAttempt += 1) {
      writerTask = atlas.createTask(`Revise deliverable: ${brief.projectName} (attempt ${revisionAttempt})`, `Revise the deliverable using the independent customer-review and quality findings: ${quality.revisionInstructions.join("; ")}`, "high", { missionId: mission.id, kind: "content-generation", assignedAgent: "writer", input: { brief, research: writerResearch, analysis: completedAnalysis.result, tone: brief.tone, deliverableType: brief.deliverableType, previousContent: completedWriter.result?.content, revisionInstructions: quality.revisionInstructions, revisionAttempt, qualityReviewPending: true }, maxAttempts: 1 });
      completedWriter = await executeCreatedTask(atlas, writerTask);
      quality = qualityReport(brief, completedWriter, completedResearch, completedAnalysis, revisionAttempt);
      customerReview = runCustomerReview(brief, completedWriter, completedResearch, completedAnalysis, revisionAttempt);
      quality = applyCustomerReview(quality, customerReview);
      atlas.emit("mission.quality_gate", { missionId: mission.id, taskId: completedWriter.id, passed: quality.passed, blockers: quality.blockers, warnings: quality.warnings, revisionAttempt: quality.revisionAttempt, adversarialReview: customerReview });
    }

    if (!quality.passed) throw new Error(`Delivery blocked by customer quality gate after ${quality.revisionAttempt} revision attempt(s): ${quality.blockers.map((item) => item.message).join(" | ")}`);
    const deliverable = completedWriter.result?.content;
    if (typeof deliverable !== "string" || deliverable.trim().length < 100) throw new Error("Writer stage did not produce a usable deliverable");

    const deliveryTask = atlas.createTask(`Package deliverable: ${brief.projectName}`, "Create a delivery-ready artifact only after customer quality verification and adversarial customer review.", "high", { missionId: mission.id, kind: "delivery", assignedAgent: "operator", input: { projectName: brief.projectName, deliverableType: brief.deliverableType, content: deliverable, qualityGate: quality, successCriteria: brief.successCriteria }, maxAttempts: 1 });
    const completedDelivery = await executeCreatedTask(atlas, deliveryTask);
    const artifact = completedDelivery.result?.artifact;
    if (!artifact || typeof artifact !== "object") throw new Error("Delivery stage did not produce an artifact");

    atlas.updateMissionStatus(mission.id, "completed");
    return { missionId: mission.id, researchTask: completedResearch, analysisTask: completedAnalysis, writerTask: completedWriter, deliveryTask: completedDelivery, deliverable, artifact: artifact as DeliveryArtifact, qualityGate: quality, customerReview };
  } catch (error) {
    const currentMission = atlas.getState().missions?.find((item) => item.id === mission.id);
    if (currentMission?.status === "running") atlas.updateMissionStatus(mission.id, "failed");
    throw error;
  }
}
