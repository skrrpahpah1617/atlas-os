import assert from "node:assert/strict";
import { writerAgent } from "../agents/writer";
import type { AtlasTask } from "../core/types";

async function run(): Promise<void> {
  const now = new Date().toISOString();
  const task: AtlasTask = {
    id: crypto.randomUUID(),
    title: "Produce zero-cost report",
    description: "Produce a report from verified evidence.",
    kind: "content-generation",
    assignedAgent: "writer",
    priority: "high",
    status: "pending",
    input: {
      brief: {
        objective: "Produce a concise report for business decision makers.",
        requirements: ["identify the verified signal", "provide practical next steps"],
        constraints: ["public information only"],
        audience: "business decision makers",
        tone: "direct and professional",
        deliverableType: "market report",
        successCriteria: ["evidence-backed", "actionable"],
      },
      research: {
        evidence: [{ source: "https://example.com/source", observation: "The market shows a measurable demand signal.", relevance: "decision input" }],
      },
      analysis: {
        analysis: {
          findings: ["The market shows a measurable demand signal."],
          evidenceReferences: [1],
          evidenceCount: 1,
        },
      },
      deliverableType: "market report",
      tone: "direct and professional",
    },
    createdAt: now,
    updatedAt: now,
  };

  await writerAgent.run(task);
  assert.equal(task.result?.generationMode, "zero-cost-deterministic");
  assert.deepEqual(task.result?.resourceUsage, {
    modelCalls: 0,
    toolCalls: 0,
    externalRequests: 0,
    retries: 0,
    runtimeMs: 0,
    estimatedCostUsd: 0,
  });
  assert.match(String(task.result?.content), /The market shows a measurable demand signal/);
  assert.match(String(task.result?.content), /identify the verified signal/);
  assert.match(String(task.result?.content), /example\.com/);
  console.log("ATLAS zero-cost writer tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
