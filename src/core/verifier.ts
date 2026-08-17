import type { AtlasTask } from "./types";

export interface VerificationResult { ok: boolean; reason?: string; }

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
    const decision = qualification as { score?: unknown; qualified?: unknown; decision?: { action?: unknown } };
    if (typeof decision.score !== "number" || decision.score < 0 || decision.score > 100) return { ok: false, reason: "Qualification result contains an invalid score." };
    if (typeof decision.qualified !== "boolean") return { ok: false, reason: "Qualification result is missing a boolean qualified decision." };
    if (!decision.decision || !["outreach", "research", "monitor", "reject"].includes(String(decision.decision.action))) return { ok: false, reason: "Qualification result contains an invalid next-action decision." };
  }

  if (task.kind === "research") {
    const evidenceAdded = task.result.evidenceAdded;
    if (typeof task.result.website !== "string" || !task.result.website.trim()) return { ok: false, reason: "Research result is missing the verified source website." };
    if (typeof evidenceAdded !== "number" || evidenceAdded < 1) return { ok: false, reason: "Research cannot be verified successful without collected evidence." };
  }

  if (task.kind === "analysis") {
    const evidenceCount = task.result.evidenceCount;
    const analysis = task.result.analysis;
    const evidenceUsed = task.result.evidenceUsed;
    if (typeof analysis !== "string" || analysis.trim().length < 100) return { ok: false, reason: "Analysis cannot be verified without substantial synthesis." };
    if (typeof evidenceCount !== "number" || evidenceCount < 1) return { ok: false, reason: "Analysis cannot be verified without evidence references." };
    if (!Array.isArray(evidenceUsed) || evidenceUsed.length < 1) return { ok: false, reason: "Analysis cannot be verified without the evidence items used to support it." };
    if (task.result.agent !== "analyst") return { ok: false, reason: "Project analysis must be produced by the analyst agent." };
  }

  if (task.kind === "content-generation") {
    const content = task.result.content;
    if (typeof content !== "string" || content.trim().length < 100) return { ok: false, reason: "A client deliverable cannot be verified successful without substantial output content." };
    if (task.result.agent !== "writer") return { ok: false, reason: "Client content must be produced by the writer agent." };
    if (!task.input?.analysis || typeof task.input.analysis !== "object") return { ok: false, reason: "Client content cannot be verified without the structured analysis package." };
  }

  return { ok: true };
}
