import type { AtlasTask } from "./types";
import { evaluateDeliverable } from "./quality-gate";

export interface VerificationResult { ok: boolean; reason?: string; }

function isValidPassingQualityGate(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const report = value as Record<string, unknown>;
  if (report.passed !== true) return false;
  if (typeof report.score !== "number" || report.score < 80 || report.score > 100) return false;
  if (!Array.isArray(report.blockers) || report.blockers.length > 0) return false;
  if (!Array.isArray(report.warnings)) return false;
  if (!Array.isArray(report.checks) || report.checks.length < 1) return false;
  if (report.checks.some((check) => {
    if (!check || typeof check !== "object") return true;
    const item = check as Record<string, unknown>;
    return typeof item.name !== "string" || typeof item.passed !== "boolean" || typeof item.blocking !== "boolean" || typeof item.detail !== "string";
  })) return false;
  if (report.checks.some((check) => {
    const item = check as Record<string, unknown>;
    return item.blocking === true && item.passed !== true;
  })) return false;
  if (!Array.isArray(report.revisionInstructions)) return false;
  if (typeof report.evaluatedAt !== "string" || !report.evaluatedAt.trim()) return false;
  if (typeof report.revisionAttempt !== "number" || report.revisionAttempt < 0 || !Number.isInteger(report.revisionAttempt)) return false;
  return true;
}

function stableQualityGateShape(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const report = value as Record<string, unknown>;
  const stable = { ...report };
  delete stable.evaluatedAt;
  return JSON.stringify(stable);
}

function independentlyVerifyDeliveryQuality(task: AtlasTask, artifact: Record<string, unknown>): VerificationResult {
  const brief = task.input?.brief;
  const research = task.input?.research;
  const analysis = task.input?.analysis;
  const content = task.input?.content;
  const suppliedQualityGate = artifact.qualityGate;

  if (!brief || typeof brief !== "object") return { ok: false, reason: "Delivery verification requires the original validated client brief." };
  if (!research || typeof research !== "object") return { ok: false, reason: "Delivery verification requires the verified research package." };
  if (!analysis || typeof analysis !== "object") return { ok: false, reason: "Delivery verification requires the evidence-backed analysis package." };
  if (typeof content !== "string" || !content.trim()) return { ok: false, reason: "Delivery verification requires the exact client deliverable content." };
  if (!isValidPassingQualityGate(suppliedQualityGate)) return { ok: false, reason: "Delivery is blocked because the customer quality report is missing, malformed, or not independently verifiable." };

  const freshQualityGate = evaluateDeliverable({
    brief: brief as Parameters<typeof evaluateDeliverable>[0]["brief"],
    content,
    research: research as Parameters<typeof evaluateDeliverable>[0]["research"],
    analysis: analysis as Parameters<typeof evaluateDeliverable>[0]["analysis"],
    revisionAttempt: (suppliedQualityGate as { revisionAttempt: number }).revisionAttempt,
  });

  if (!freshQualityGate.passed) {
    return { ok: false, reason: `Independent customer quality verification failed: ${freshQualityGate.blockers.map((item) => item.message).join("; ")}` };
  }
  if (stableQualityGateShape(suppliedQualityGate) !== stableQualityGateShape(freshQualityGate)) {
    return { ok: false, reason: "Delivery quality report does not match an independent re-evaluation of the exact deliverable and source context." };
  }

  return { ok: true };
}

export function verifyTaskResult(task: AtlasTask): VerificationResult {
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
    const evidenceCount = task.result.evidenceCount;
    const references = task.result.evidenceReferences;
    if (!analysis || typeof analysis !== "object") return { ok: false, reason: "Analysis cannot be verified without a structured analysis package." };
    const packageRecord = analysis as Record<string, unknown>;
    if (typeof packageRecord.summary !== "string" || !packageRecord.summary.trim()) return { ok: false, reason: "Analysis package is missing a summary." };
    if (!Array.isArray(packageRecord.findings) || packageRecord.findings.length < 1) return { ok: false, reason: "Analysis cannot be verified without evidence-backed findings." };
    if (typeof evidenceCount !== "number" || evidenceCount < 1) return { ok: false, reason: "Analysis cannot be verified without an evidence count." };
    if (!Array.isArray(references) || references.length < 1 || references.some((item) => typeof item !== "number" || item < 1 || item > evidenceCount)) return { ok: false, reason: "Analysis evidence references are missing or invalid." };
    if (!Array.isArray(task.result.successCriteriaMet) || !task.result.successCriteriaMet.includes("analysis verified")) return { ok: false, reason: "Analysis success criterion was not explicitly verified." };
  }

  if (task.kind === "content-generation") {
    const content = task.result.content;
    if (typeof content !== "string" || content.trim().length < 100) return { ok: false, reason: "A client deliverable cannot be verified successful without substantial output content." };
    if (task.result.agent !== "writer") return { ok: false, reason: "Client content must be produced by the writer agent." };
    if (task.result.analysisProvided !== true) return { ok: false, reason: "Client content cannot be verified without an analysis package." };
  }

  if (task.kind === "delivery") {
    const artifact = task.result.artifact;
    if (!artifact || typeof artifact !== "object") return { ok: false, reason: "Delivery cannot be verified without an artifact object." };
    const candidate = artifact as Record<string, unknown>;
    if (typeof candidate.filename !== "string" || !candidate.filename.trim()) return { ok: false, reason: "Delivery artifact is missing a filename." };
    if (candidate.mimeType !== "text/markdown") return { ok: false, reason: "Delivery artifact must be a Markdown document." };
    if (typeof candidate.content !== "string" || candidate.content.trim().length < 100) return { ok: false, reason: "Delivery artifact is missing substantial content." };
    if (typeof candidate.byteLength !== "number" || candidate.byteLength !== Buffer.byteLength(candidate.content, "utf8")) return { ok: false, reason: "Delivery artifact byte length does not match its content." };
    const qualityVerification = independentlyVerifyDeliveryQuality(task, candidate);
    if (!qualityVerification.ok) return qualityVerification;
  }

  return { ok: true };
}
