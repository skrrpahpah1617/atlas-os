import assert from "node:assert/strict";
import { LlmClient } from "../tools/llm/client";
import { writerAgent } from "../agents/writer";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";

function task(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "Draft client deliverable",
    description: "Write a research-backed deliverable.",
    kind: "content-generation",
    priority: "medium",
    status: "pending",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function runOutcomeTests(): Promise<void> {
  let capturedBody: Record<string, unknown> | undefined;
  const fetchImpl: typeof fetch = async (_input, init) => {
    capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: "A polished, specific deliverable with enough detail to pass the substantial-output verification gate and serve as a client-ready result." } }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const client = new LlmClient({
    baseUrl: "https://llm.example.test/v1",
    apiKey: "test-key",
    model: "test-model",
    fetchImpl,
  });

  const generated = await client.complete([
    { role: "user", content: "Write a short client report." },
  ]);
  assert.match(generated, /polished, specific deliverable/);
  assert.equal(capturedBody?.model, "test-model");
  assert.equal(Array.isArray(capturedBody?.messages), true);

  const writerTask = task({
    input: {
      brief: "Create a concise market report for a technology services buyer.",
      research: "The supplied research says the buyer values reliability and clear implementation timelines.",
      tone: "direct and professional",
      deliverableType: "market report",
    },
  });

  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";

  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    await writerAgent.run(writerTask);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
  }

  assert.equal(writerTask.result?.agent, "writer");
  assert.equal(verifyTaskResult(writerTask).ok, true, "a substantial writer result should pass delivery verification");

  assert.equal(
    verifyTaskResult(task({ result: { status: "completed", summary: "too short", agent: "writer", content: "tiny" } })).ok,
    false,
    "short client output must not be treated as a verified deliverable",
  );

  assert.equal(
    verifyTaskResult(task({ result: { status: "completed", summary: "wrong agent", agent: "operator", content: "A long enough output that should still fail because it was not produced by the writer agent.".repeat(2) } })).ok,
    false,
    "client content must be produced by the writer agent",
  );

  console.log("Outcome pipeline tests passed.");
}

void runOutcomeTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
