import assert from "node:assert/strict";
import { LlmClient } from "../tools/llm/client";
import { analystAgent } from "../agents/analyst";
import { writerAgent } from "../agents/writer";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";

function task(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), title: "Draft client deliverable", description: "Write a research-backed deliverable.", kind: "content-generation", priority: "medium", status: "pending", createdAt: now, updatedAt: now, ...overrides };
}

async function runOutcomeTests(): Promise<void> {
  let capturedBodies: Array<Record<string, unknown>> = [];
  const fetchImpl: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    capturedBodies.push(body);
    const messages = Array.isArray(body.messages) ? body.messages.map((item) => String((item as Record<string, unknown>).content ?? "")).join("\n") : "";
    const content = messages.includes("Produce only the requested deliverable") || messages.includes("Write a short client report")
      ? "A polished, specific deliverable with enough detail to pass the substantial-output verification gate and serve as a client-ready result."
      : "The supplied evidence indicates that reliability should be a central theme. [Evidence 1] The available source supports this conclusion, while the evidence does not establish broader market claims or statistics. [Evidence 1] The writer should preserve that boundary and present remaining uncertainty clearly.";
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const client = new LlmClient({ baseUrl: "https://llm.example.test/v1", apiKey: "test-key", model: "test-model", fetchImpl });
  const generated = await client.complete([{ role: "user", content: "Write a short client report." }]);
  assert.match(generated, /polished, specific deliverable/);
  assert.equal(capturedBodies[0]?.model, "test-model");
  assert.equal(Array.isArray(capturedBodies[0]?.messages), true);

  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;

  try {
    const analysisTask: AtlasTask = task({
      title: "Analyze verified research", description: "Synthesize verified evidence.", kind: "analysis",
      input: {
        brief: { projectName: "Market Report", objective: "Assess the buyer's needs", requirements: ["Identify the strongest needs"], constraints: [], audience: "Technology buyer", tone: "direct", deliverableType: "market report", successCriteria: ["research verified"], referenceUrls: ["https://example.com/source"] },
        research: { evidence: [{ source: "https://example.com/source", observation: "The buyer values reliability.", relevance: "Relevant to the objective." }, { source: "https://example.com/source", observation: "The buyer values clear implementation timelines.", relevance: "Relevant to the objective." }] },
      },
    });
    await analystAgent.run(analysisTask);
    assert.equal(analysisTask.result?.agent, "analyst");
    assert.equal(analysisTask.result?.evidenceCount, 1);
    assert.equal(verifyTaskResult(analysisTask).ok, true, "substantial evidence-backed analysis should verify");

    const writerTask = task({
      input: {
        brief: "Create a concise market report for a technology services buyer.",
        research: { evidence: [{ source: "https://example.com/source", observation: "The buyer values reliability.", relevance: "Relevant." }] },
        analysis: { analysis: "The supplied evidence indicates that reliability should be a central theme of the report. The deliverable should explain this finding without adding unsupported market claims or statistics, and it should clearly distinguish the evidence-backed observation from any remaining uncertainty.", evidenceCount: 1, evidenceUsed: [{ source: "https://example.com/source", observation: "The buyer values reliability.", relevance: "Relevant." }] },
        tone: "direct and professional", deliverableType: "market report",
      },
    });
    await writerAgent.run(writerTask);
    assert.equal(writerTask.result?.agent, "writer");
    assert.equal(verifyTaskResult(writerTask).ok, true, "writer output with verified analysis should pass delivery verification");

    assert.equal(verifyTaskResult(task({ result: { status: "completed", summary: "too short", agent: "writer", content: "tiny" } })).ok, false, "short client output must not be treated as a verified deliverable");
    assert.equal(verifyTaskResult(task({ result: { status: "completed", summary: "missing analysis", agent: "writer", content: "A long enough output that should fail because its input contained no verified analysis.".repeat(2) } })).ok, false, "client content must not verify without a structured analysis package");
    assert.equal(verifyTaskResult(task({ kind: "analysis", result: { status: "completed", summary: "weak", agent: "analyst", analysis: "too short", evidenceCount: 1, evidenceUsed: [{ source: "x" }] } })).ok, false, "weak analysis must not be treated as a verified synthesis");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
  }

  console.log("Outcome pipeline tests passed.");
}

void runOutcomeTests().catch((error) => { console.error(error); process.exitCode = 1; });
