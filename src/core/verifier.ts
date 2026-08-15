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

  return { ok: true };
}
