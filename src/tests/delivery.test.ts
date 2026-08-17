import assert from "node:assert/strict";
import { operatorAgent } from "../agents/operator";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";

function task(): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Package client deliverable", description: "Create a delivery-ready artifact.", kind: "delivery", assignedAgent: "operator", priority: "high", status: "pending",
    input: { projectName: "Acme Market Report", deliverableType: "market report", content: "A substantial client-ready report body with verified findings, clear recommendations, and enough detail to be useful to a professional decision maker." },
    createdAt: now, updatedAt: now,
  };
}

async function run(): Promise<void> {
  const valid = task();
  await operatorAgent.run(valid);
  assert.equal(verifyTaskResult(valid).ok, true);
  const artifact = valid.result?.artifact as Record<string, unknown>;
  assert.equal(artifact.mimeType, "text/markdown");
  assert.equal(artifact.filename, "acme-market-report.md");
  assert.match(String(artifact.content), /^# Acme Market Report/m);
  assert.ok(Number(artifact.byteLength) > 0);

  const missing = task();
  missing.result = { agent: "operator", status: "completed", summary: "Delivery completed" };
  assert.equal(verifyTaskResult(missing).ok, false);

  const empty = task();
  empty.result = { agent: "operator", status: "completed", summary: "Artifact", artifact: { filename: "empty.md", mimeType: "text/markdown", content: "", byteLength: 0 } };
  assert.equal(verifyTaskResult(empty).ok, false);
  console.log("ATLAS delivery artifact tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
