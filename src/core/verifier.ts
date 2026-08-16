import type { AtlasTask } from "./types";

export interface VerificationResult {
  ok: boolean;
  reason?: string;
}

export function verifyTaskResult(task: AtlasTask): VerificationResult {
  if (!task.result || typeof task.result !== "object") {
    return { ok: false, reason: "Agent completed without a structured result." };
  }

  const status = task.result.status;
  if (status !== "completed") {
    return {
      ok: false,
      reason: `Agent result status must be completed, received ${JSON.stringify(status)}.`,
    };
  }

  if (typeof task.result.summary !== "string" || task.result.summary.trim().length === 0) {
    return { ok: false, reason: "Agent result is missing a non-empty summary." };
  }

  if (task.result.degraded === true) {
    return {
      ok: false,
      reason: "Agent reported degraded execution; a degraded result cannot be treated as verified success.",
    };
  }

  if (task.kind === "prospecting") {
    const prospectsFound = task.result.prospectsFound;
    const prospects = task.result.prospects;
    if (typeof prospectsFound !== "number" || prospectsFound < 1 || !Array.isArray(prospects) || prospects.length < 1) {
      return {
        ok: false,
        reason: "Prospecting cannot be verified successful without at least one discovered prospect.",
      };
    }
  }

  if (task.kind === "research") {
    const evidenceAdded = task.result.evidenceAdded;
    if (typeof task.result.website !== "string" || task.result.website.trim().length === 0) {
      return { ok: false, reason: "Research result is missing the verified source website." };
    }
    if (typeof evidenceAdded !== "number" || evidenceAdded < 1) {
      return { ok: false, reason: "Research cannot be verified successful without collected evidence." };
    }
  }

  if (task.kind === "content-generation") {
    const content = task.result.content;
    if (typeof content !== "string" || content.trim().length < 100) {
      return {
        ok: false,
        reason: "A client deliverable cannot be verified successful without substantial output content.",
      };
    }
    if (task.result.agent !== "writer") {
      return {
        ok: false,
        reason: "Client content must be produced by the writer agent.",
      };
    }
  }

  return { ok: true };
}
