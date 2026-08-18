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

  if (task.type === "delivery") {
    const artifact = task.result.artifact;
    if (!artifact || typeof artifact !== "object") return { ok: false, reason: "Delivery task completed without a delivery artifact." };
    const verification = independentlyVerifyDeliveryQuality(task, artifact as Record<string, unknown>);
    if (!verification.ok) return verification;
  }

  return { ok: true };
}
