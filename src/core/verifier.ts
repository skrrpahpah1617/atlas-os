import { createDeliveryArtifact } from "./delivery";
import { evaluateDeliverable } from "./quality-gate";
import { reviewAsCustomer } from "./customer-review";
import type { AtlasProjectBrief } from "./brief";
import type { AnalysisPackage, EvidenceItem } from "./analysis";
import type { AtlasState, AtlasTask } from "./types";

export interface VerificationResult { ok: boolean; reason?: string; }

function sameJson(left: unknown, right: unknown): boolean {
  try { return JSON.stringify(left) === JSON.stringify(right); } catch { return false; }
}

function comparableGate(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const clone = structuredClone(value) as Record<string, unknown>;
  delete clone.evaluatedAt;
  delete clone.reviewedAt;
  const review = clone.adversarialReview;
  if (review && typeof review === "object") {
    const reviewClone = review as Record<string, unknown>;
    delete reviewClone.reviewedAt;
    clone.adversarialReview = reviewClone;
  }
  return clone;
}

function sameGate(left: unknown, right: unknown): boolean {
  return sameJson(comparableGate(left), comparableGate(right));
}

function findDependency(state: AtlasState | undefined, task: AtlasTask, kind: AtlasTask["kind"]): AtlasTask | undefined {
  if (!state) return undefined;
  return (task.dependsOnTaskIds ?? [])
    .map((id) => state.tasks.find((candidate) => candidate.id === id))
    .find((candidate) => candidate?.kind === kind && candidate?.status === "completed");
}

export function verifyTaskResult(task: AtlasTask, state?: AtlasState): VerificationResult {
  if (!task.result || typeof task.result !== "object") return { ok: false, reason: "Agent completed without a structured result." };
  if (task.result.status !== "completed") return { ok: false, reason: `Agent result status must be completed, received ${JSON.stringify(task.result.status)}.` };
  if (typeof task.result.summary !== "string" || !task.result.summary.trim()) return { ok: false, reason: "Agent result is missing a non-empty summary." };
  if (task.result.degraded === true) return { ok: false, reason: "Agent reported degraded execution; a degraded result cannot be treated as verified success." };

  if (task.kind === "prospecting") {
    const prospectsFound = task.result.prospectsFound;
    const prospects = task.result.prospects;
    if (typeof prospectsFound !== "number" || prospectsFound < 1 || !Array.isArray(prospects) || prospects.length < 1) return { ok: false, reason: "Prospecting cannot be verified successful without at least one discovered prospect." };
  }

  if (task.kind === "qualification") {
    const prospectId = task.result.prospectId;
    const qualification = task.result.qualification;
    if (typeof prospectId !== "string" || !prospectId.trim()) return { ok: false, reason: "Qualification result is missing the prospect identifier." };
    if (!qualification || typeof qualification !== "object") return { ok: false, reason: "Qualification result is missing the structured qualification decision." };
    const decision = qualification as { score?: unknown; qualified?: unknown; criteria?: { hasEvidence?: unknown }; decision?: { action?: unknown } };
    if (typeof decision.score !== "number" || decision.score < 0 || decision.score > 100) return { ok: false, reason: "Qualification result contains an invalid score." };
    if (typeof decision.qualified !== "boolean") return { ok: false, reason: "Qualification result is missing a boolean qualified decision." };
    if (!decision.decision || !["outreach", "research", "monitor", "reject"].includes(String(decision.decision.action))) return { ok: false, reason: "Qualification result contains an invalid next-action decision." };
    const evidenceCount = task.result.evidenceCount;
    if (typeof evidenceCount !== "number" || evidenceCount < 1 || decision.criteria?.hasEvidence !== true) return { ok: false, reason: "Qualification cannot be verified without source-backed prospect evidence." };
  }

  if (task.kind === "research") {
    const evidenceAdded = task.result.evidenceAdded;
    if (typeof task.result.website !== "string" || !task.result.website.trim()) return { ok: false, reason: "Research result is missing the verified source website." };
    if (typeof evidenceAdded !== "number" || evidenceAdded < 1) return { ok: false, reason: "Research cannot be verified successful without evidence." };
  }

  if (task.kind === "analysis") {
    const analysis = task.result.analysis;
    const references = task.result.evidenceReferences;
    const upstreamResearch = task.input?.research;
    const upstreamEvidence = upstreamResearch && typeof upstreamResearch === "object" && Array.isArray((upstreamResearch as Record<string, unknown>).evidence)
      ? (upstreamResearch as Record<string, unknown>).evidence as unknown[]
      : [];
    if (!analysis || typeof analysis !== "object") return { ok: false, reason: "Analysis cannot be verified without a structured analysis package." };
    const packageRecord = analysis as Record<string, unknown>;
    if (typeof packageRecord.summary !== "string" || !packageRecord.summary.trim()) return { ok: false, reason: "Analysis package is missing a summary." };
    if (!Array.isArray(packageRecord.findings) || packageRecord.findings.length < 1) return { ok: false, reason: "Analysis cannot be verified without evidence-backed findings." };
    if (upstreamEvidence.length < 1) return { ok: false, reason: "Analysis cannot be verified without authoritative upstream research evidence." };
    if (!Array.isArray(references) || references.length < 1 || references.some((item) => typeof item !== "number" || item < 1 || item > upstreamEvidence.length)) return { ok: false, reason: "Analysis evidence references are missing or exceed authoritative upstream evidence." };
    const claimedCount = task.result.evidenceCount;
    if (claimedCount !== upstreamEvidence.length) return { ok: false, reason: "Analysis evidence count does not match authoritative upstream research evidence." };
  }

  if (task.kind === "content-generation") {
    const content = task.result.content;
    if (typeof content !== "string" || !content.trim()) return { ok: false, reason: "A writer task cannot be verified without output content." };
    if (task.result.agent !== "writer") return { ok: false, reason: "Client content must be produced by the writer agent." };
    const upstreamAnalysis = task.input?.analysis;
    if (!upstreamAnalysis || typeof upstreamAnalysis !== "object") return { ok: false, reason: "Client content cannot be verified without an authoritative upstream analysis package." };
    if (task.result.analysisProvided !== true) return { ok: false, reason: "Client content cannot be verified without an analysis package." };
    const deferredQualityReview = task.input?.qualityReviewPending === true;
    if (!deferredQualityReview && content.trim().length < 100) return { ok: false, reason: "A client deliverable cannot be verified successful without substantial output content." };
  }

  if (task.kind === "delivery") {
    const artifact = task.result.artifact;
    const qualityGate = task.result.qualityGate;
    const authoritativeGate = task.input?.qualityGate;
    if (!authoritativeGate || typeof authoritativeGate !== "object") return { ok: false, reason: "Delivery cannot be verified without an authoritative core workflow quality gate." };
    if (!state) return { ok: false, reason: "Delivery verification requires authoritative state for provenance validation." };
    const writerTask = findDependency(state, task, "content-generation");
    if (!writerTask) return { ok: false, reason: "Delivery cannot be verified without a completed authoritative writer dependency." };
    const writerContent = writerTask.result?.content;
    if (typeof writerContent !== "string" || !writerContent.trim()) return { ok: false, reason: "Delivery cannot be verified without authoritative writer content." };
    const expectedContent = task.input?.content;
    if (expectedContent !== writerContent) return { ok: false, reason: "Delivery input content does not match the completed writer task output." };
    const writerInput = writerTask.input ?? {};
    const brief = writerInput.brief;
    const research = writerInput.research;
    const analysis = writerInput.analysis;
    if (!brief || typeof brief !== "object" || !research || typeof research !== "object" || !analysis || typeof analysis !== "object") return { ok: false, reason: "Delivery cannot be independently verified without the writer's authoritative brief, research, and analysis lineage." };
    const rawEvidence = (research as Record<string, unknown>).evidence;
    const evidence: EvidenceItem[] = Array.isArray(rawEvidence)
      ? rawEvidence.filter((item): item is EvidenceItem => Boolean(item && typeof item === "object"))
      : [];
    const analysisPackage = analysis as AnalysisPackage;
    const briefPackage = brief as AtlasProjectBrief;
    const recomputedQuality = evaluateDeliverable({ brief: briefPackage, content: writerContent, research: { evidence }, analysis: analysisPackage });
    const recomputedReview = reviewAsCustomer({ brief: briefPackage, content: writerContent, evidence, analysis: analysisPackage });
    const expectedGate = {
      ...recomputedQuality,
      passed: recomputedQuality.passed && recomputedReview.passed,
      blockers: [...recomputedQuality.blockers, ...recomputedReview.blockers.map((item: { severity: string; category: string; message: string }) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))],
      warnings: [...recomputedQuality.warnings, ...recomputedReview.warnings.map((item: { severity: string; category: string; message: string }) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))],
      revisionInstructions: [...new Set([...recomputedQuality.revisionInstructions, ...recomputedReview.revisionInstructions])],
      adversarialReview: recomputedReview,
    };
    if (!sameGate(authoritativeGate, expectedGate)) return { ok: false, reason: "Delivery quality gate does not match a fresh deterministic verification of the authoritative writer lineage." };
    if (!qualityGate || typeof qualityGate !== "object" || !sameGate(qualityGate, expectedGate)) return { ok: false, reason: "Delivery result quality gate does not match the independently recomputed authoritative gate." };
    const qualityReport = expectedGate as { passed?: unknown; blockers?: unknown; adversarialReview?: { passed?: unknown } };
    if (qualityReport.passed !== true) return { ok: false, reason: "Delivery cannot be verified without a passing customer quality gate." };
    if (!Array.isArray(qualityReport.blockers) || qualityReport.blockers.length > 0) return { ok: false, reason: "Delivery quality report contains blocking defects." };
    if (qualityReport.adversarialReview?.passed !== true) return { ok: false, reason: "Delivery cannot be verified without an explicit passing adversarial customer review." };
    if (!artifact || typeof artifact !== "object") return { ok: false, reason: "Delivery cannot be verified without an artifact object." };
    const candidate = artifact as Record<string, unknown>;
    const projectName = task.input?.projectName;
    const deliverableType = task.input?.deliverableType;
    if (typeof projectName !== "string" || !projectName.trim() || typeof deliverableType !== "string" || !deliverableType.trim()) return { ok: false, reason: "Delivery cannot be verified without authoritative project and deliverable metadata." };
    if (typeof expectedContent !== "string" || expectedContent.trim().length < 100) return { ok: false, reason: "Delivery cannot be verified without authoritative source content." };
    const expectedArtifact = createDeliveryArtifact(projectName, deliverableType, expectedContent, "verification");
    if (candidate.content !== expectedArtifact.content) return { ok: false, reason: "Delivery artifact content does not match the authoritative packaged deliverable." };
    if (typeof candidate.filename !== "string" || !candidate.filename.trim()) return { ok: false, reason: "Delivery artifact is missing a filename." };
    if (candidate.mimeType !== "text/markdown") return { ok: false, reason: "Delivery artifact must be a Markdown document." };
    if (typeof candidate.content !== "string" || candidate.content.trim().length < 100) return { ok: false, reason: "Delivery artifact is missing substantial content." };
    if (typeof candidate.byteLength !== "number" || candidate.byteLength !== Buffer.byteLength(candidate.content, "utf8")) return { ok: false, reason: "Delivery artifact byte length does not match its content." };
  }

  return { ok: true };
}
