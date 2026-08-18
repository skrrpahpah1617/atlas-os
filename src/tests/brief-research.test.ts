import assert from "node:assert/strict";
import { researchAgent } from "../agents/research";
import type { AtlasTask } from "../core/types";

async function run(): Promise<void> {
  const brief = {
    projectName: "Quarterly market report",
    objective: "Understand market positioning and commercial signals relevant to a B2B buyer.",
    requirements: ["Identify commercial offerings", "Capture evidence from supplied sources"],
    constraints: ["Use only supplied public URLs"],
    audience: "B2B decision maker",
    tone: "Direct and analytical",
    deliverableType: "Research report",
    successCriteria: ["Every finding has a source"],
    referenceUrls: ["https://93.184.216.34"],
  };

  const task: AtlasTask = {
    id: crypto.randomUUID(),
    title: "Research quarterly market report",
    kind: "research",
    priority: "medium",
    status: "pending",
    input: { brief },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    "<html><head><title>Example Source</title></head><body><h1>Services</h1><p>Contact us for a demo. Our workflow automation integrates with existing systems.</p></body></html>",
    { status: 200, headers: { "content-type": "text/html" } },
  );

  try {
    await researchAgent.run(task);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(task.result?.status, "completed");
  assert.equal(task.result?.researchType, "project-brief");
  assert.equal(task.result?.projectName, brief.projectName);
  assert.equal(task.result?.evidenceAdded, 3);
  assert.equal(Array.isArray(task.result?.sources), true);
  assert.equal(Array.isArray(task.result?.evidence), true);
  assert.equal(task.result?.website, "https://93.184.216.34/", "web URLs are normalized through the safe fetch boundary");

  const invalidTask: AtlasTask = {
    ...task,
    id: crypto.randomUUID(),
    result: undefined,
    input: { brief: { ...brief, successCriteria: [] } },
  };

  await assert.rejects(
    () => researchAgent.run(invalidTask),
    /prospectId or a validated input\.brief/,
    "invalid briefs must not enter the brief-research path",
  );

  console.log("Brief research tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
