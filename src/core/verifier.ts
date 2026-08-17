import fs from "node:fs";
import path from "node:path";
import type { AtlasTask } from "./types";

export interface VerificationResult {
  ok: boolean;
  reason?: string;
}

const MAX_DELIVERY_ARTIFACT_BYTES = 5 * 1024 * 1024;
const DELIVERY_ROOT = path.resolve(process.cwd(), "data", "deliverables");

function isWithinDeliveryRoot(filePath: string): boolean {
  const resolved = path.resolve(filePath);
  return resolved === DELIVERY_ROOT || resolved.startsWith(`${DELIVERY_ROOT}${path.sep}`);
}

export function verifyTaskResult(task: AtlasTask): VerificationResult {
  if (!task.result || typeof task.result !== "object") {
    return { ok: false, reason: "Agent completed without a structured result." };
  }

  const status = task.result.status;
  if (status !== "completed") {
    return { ok: false, reason: `Agent result status must be completed, received ${JSON.stringify(status)}.` };
  }
  if (typeof task.result.summary !== "string" || task.result.summary.trim().length === 0) {
    return { ok: false, reason: "Agent result is missing a non-empty summary." };
  }
  if (task.result.degraded === true) {
    return { ok: false, reason: "Agent reported degraded execution; a degraded result cannot be treated as verified success." };
  }

  if (task.kind === "prospecting") {
    const prospectsFound = task.result.prospectsFound;
    const prospects = task.result.prospects;
    if (typeof prospectsFound !== "number" || prospectsFound < 1 || !Array.isArray(prospects) || prospects.length < 1) {
      return { ok: false, reason: "Prospecting cannot be verified successful without at least one discovered prospect." };
    }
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
    if (typeof task.result.website !== "string" || task.result.website.trim().length === 0) return { ok: false, reason: "Research result is missing the verified source website." };
    if (typeof evidenceAdded !== "number" || evidenceAdded < 1) return { ok: false, reason: "Research cannot be verified successful without collected evidence." };
  }

  if (task.kind === "content-generation") {
    const content = task.result.content;
    if (typeof content !== "string" || content.trim().length < 100) return { ok: false, reason: "A client deliverable cannot be verified successful without substantial output content." };
    if (task.result.agent !== "writer") return { ok: false, reason: "Client content must be produced by the writer agent." };
  }

  if (task.kind === "delivery") {
    if (task.result.agent !== "operator") return { ok: false, reason: "Delivery artifacts must be produced by the operator agent." };
    const artifact = task.result.artifact;
    if (!artifact || typeof artifact !== "object") return { ok: false, reason: "Delivery result is missing the artifact metadata." };
    const metadata = artifact as { path?: unknown; filename?: unknown; content?: unknown };
    if (typeof metadata.path !== "string" || !metadata.path.trim()) return { ok: false, reason: "Delivery result is missing the artifact path." };
    if (typeof metadata.filename !== "string" || !metadata.filename.trim()) return { ok: false, reason: "Delivery result is missing the artifact filename." };
    if (typeof metadata.content !== "string" || metadata.content.trim().length < 100) return { ok: false, reason: "Delivery result is missing substantial artifact content." };

    const resolvedPath = path.resolve(metadata.path);
    if (!isWithinDeliveryRoot(resolvedPath)) return { ok: false, reason: "Delivery artifact path is outside the ATLAS delivery directory." };

    let artifactStats: fs.Stats;
    let artifactText: string;
    try {
      const realPath = fs.realpathSync(resolvedPath);
      if (!isWithinDeliveryRoot(realPath)) return { ok: false, reason: "Delivery artifact resolves outside the ATLAS delivery directory." };
      artifactStats = fs.statSync(realPath);
      if (artifactStats.size > MAX_DELIVERY_ARTIFACT_BYTES) return { ok: false, reason: "Delivery artifact exceeds the configured size limit." };
      artifactText = fs.readFileSync(realPath, "utf-8");
    } catch {
      return { ok: false, reason: "Delivery artifact path does not point to a readable file." };
    }

    if (!artifactStats.isFile()) return { ok: false, reason: "Delivery artifact path does not point to a regular file." };
    if (path.basename(resolvedPath) !== metadata.filename) return { ok: false, reason: "Delivery artifact filename does not match its path." };
    if (!artifactText.includes(metadata.content.trim())) return { ok: false, reason: "Delivery artifact file does not contain the verified deliverable content." };
  }

  return { ok: true };
}
