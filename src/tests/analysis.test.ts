import assert from "node:assert/strict";
import { synthesizeEvidence } from "../core/analysis";
import { analystAgent } from "../agents/analyst";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";

function task(input: Record<string, unknown>): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Analyze project research", kind: "analysis", assignedAgent: "analyst",
    priority: "high", status: "pending", input, createdAt: now, updatedAt: now,
  };
}

async function run(): Promise<void> {
  const evidence = [
    { source: "https://example.com/a", observation: "The buyer prioritizes implementation speed.", relevance: "Directly relevant to the project objective." },
    { source: "https://example.com/b", observation: "The buyer publishes detailed implementation guidance.", relevance: "Shows an observable operational priority." },
  ];
  const packageResult = synthesizeEvidence(evidence);
  assert.equal(packageResult.evidenceCount, 2);
  assert.deepEqual(packageResult.evidenceReferences, [1, 2]);
  assert.match(packageResult.findings[0], /^\[Evidence 1\]/);

  assert.throws(() => synthesizeEvidence([]), /at least one evidence observation/);

  const analysisTask = task({
    brief: { projectName: "Buyer research", objective: "Understand implementation priorities" },
    research: { evidence },
  });
  await analystAgent.run(analysisTask);
  assert.equal(verifyTaskResult(analysisTask).ok, true);
  assert.equal(analysisTask.result?.agent, "analyst");
  assert.equal(analysisTask.result?.successCriteriaMet instanceof Array, true);

  const noEvidence = task({ research: { evidence: [] } });
  await assert.rejects(() => analystAgent.run(noEvidence), /at least one evidence observation/);

  console.log("ATLAS analysis tests passed");
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
