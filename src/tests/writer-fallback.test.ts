import assert from "node:assert/strict";
import { writerAgent } from "../agents/writer";
import type { AtlasTask } from "../core/types";

async function run(): Promise<void> {
  const keys = ["ATLAS_LLM_BASE_URL", "ATLAS_LLM_API_KEY", "ATLAS_LLM_MODEL"] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];

  try {
    const now = new Date().toISOString();
    const task: AtlasTask = {
      id: crypto.randomUUID(),
      title: "Produce zero-cost report",
      description: "Produce a market report from verified evidence.",
      kind: "content-generation",
      assignedAgent: "writer",
      priority: "high",
      status: "pending",
      input: {
        brief: {
          projectName: "Fallback Test",
          objective: "Produce a market report for business decision makers.",
          requirements: ["identify market signals", "provide actionable recommendations"],
          constraints: ["use public information only"],
          audience: "business decision makers",
          tone: "direct and professional",
          deliverableType: "market report",
          successCriteria: ["evidence-backed", "actionable"],
        },
        research: {
          evidence: [{ source: "https://example.com/source", observation: "The market shows a measurable demand signal.", relevance: "market signal" }],
        },
        analysis: {
          analysis: {
            summary: "Verified analysis",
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
    assert.equal(typeof task.result?.content, "string");
    assert.ok(String(task.result?.content).length > 100);
    assert.match(String(task.result?.content), /identify market signals/);
    assert.match(String(task.result?.content), /actionable recommendations/);
    assert.match(String(task.result?.content), /The market shows a measurable demand signal/);
    assert.match(String(task.result?.content), /example\.com/);
    console.log("ATLAS zero-cost writer fallback tests passed");
  } finally {
    for (const key of keys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}

run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
