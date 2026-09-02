import assert from "node:assert/strict";
import { LlmClient } from "../tools/llm/client";
import { writerAgent } from "../agents/writer";
import { createDeliveryArtifact } from "../core/delivery";
import { evaluateDeliverable } from "../core/quality-gate";
import { reviewAsCustomer } from "../core/customer-review";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasProjectBrief } from "../core/brief";
import type { AnalysisPackage, EvidenceItem } from "../core/analysis";
import type { AtlasState, AtlasTask } from "../core/types";

function task(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), title: "Draft client deliverable", description: "Write a research-backed deliverable.", kind: "content-generation", priority: "medium", status: "pending", createdAt: now, updatedAt: now, ...overrides };
}

const deliveryBrief: AtlasProjectBrief = { projectName: "Acme Market Report", objective: "Produce a useful customer report", deliverableType: "market report", audience: "professional decision maker", requirements: [], constraints: [], successCriteria: [], referenceUrls: [] };
const deliveryContent = "A sufficiently substantial client deliverable that is long enough to satisfy the delivery verifier while remaining specific, professional, and useful for the requested business decision. ".repeat(2);
const deliveryEvidence: EvidenceItem[] = [{ source: "https://example.com", observation: "The source provides verified findings for the requested business decision.", relevance: "project" }];
const deliveryAnalysis: AnalysisPackage = { summary: "Verified analysis", findings: ["The source provides verified findings for the requested business decision."], evidenceReferences: [1], evidenceCount: 1 };

function authoritativeDeliveryGate() {
  const quality = evaluateDeliverable({ brief: deliveryBrief, content: deliveryContent, research: { evidence: deliveryEvidence }, analysis: deliveryAnalysis });
  const review = reviewAsCustomer({ brief: deliveryBrief, content: deliveryContent, evidence: deliveryEvidence, analysis: deliveryAnalysis });
  return { ...quality, passed: quality.passed && review.passed, blockers: [...quality.blockers, ...review.blockers.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))], warnings: [...quality.warnings, ...review.warnings.map((item) => ({ severity: item.severity, category: `customer-review:${item.category}`, message: item.message }))], revisionInstructions: [...new Set([...quality.revisionInstructions, ...review.revisionInstructions])], adversarialReview: review };
}

function authoritativeDeliveryState(): AtlasState {
  const now = new Date().toISOString();
  const writer: AtlasTask = { id: "writer-1", missionId: "mission-1", title: "Produce client deliverable", description: "Authoritative writer output", kind: "content-generation", assignedAgent: "writer", priority: "high", status: "completed", input: { brief: deliveryBrief, research: { evidence: deliveryEvidence }, analysis: deliveryAnalysis }, result: { agent: "writer", status: "completed", summary: "Writer completed the deliverable", content: deliveryContent, analysisProvided: true }, createdAt: now, updatedAt: now };
  return { status: "idle", tasks: [writer], events: [] };
}

async function runOutcomeTests(): Promise<void> {
  let capturedBody: Record<string, unknown> | undefined;
  const fetchImpl: typeof fetch = async (_input, init) => {
    capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ choices: [{ message: { content: "A polished, specific deliverable with enough detail to pass the substantial-output verification gate and serve as a client-ready result." } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const client = new LlmClient({ baseUrl: "https://llm.example.test/v1", apiKey: "test-key", model: "test-model", fetchImpl });
  const generated = await client.complete([{ role: "user", content: "Write a short client report." }]);
  assert.match(generated, /polished, specific deliverable/);
  assert.equal(capturedBody?.model, "test-model");
  assert.equal(Array.isArray(capturedBody?.messages), true);

  const writerTask = task({ input: {
    brief: "Create a concise market report for a technology services buyer.",
    research: { evidence: [{ source: "https://example.com", observation: "The buyer values reliability." }] },
    analysis: { analysis: { summary: "Reliability is a supported priority.", findings: ["[Evidence 1] The buyer values reliability."], evidenceReferences: [1], evidenceCount: 1 }, evidenceCount: 1, evidenceReferences: [1] },
    tone: "direct and professional", deliverableType: "market report",
  } });

  const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
  const previousApiKey = process.env.ATLAS_LLM_API_KEY;
  const previousModel = process.env.ATLAS_LLM_MODEL;
  process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
  process.env.ATLAS_LLM_API_KEY = "test-key";
  process.env.ATLAS_LLM_MODEL = "test-model";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try { await writerAgent.run(writerTask); } finally {
    globalThis.fetch = originalFetch;
    if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
    if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
  }

  assert.equal(writerTask.result?.agent, "writer");
  assert.equal(writerTask.result?.analysisProvided, true);
  assert.equal(verifyTaskResult(writerTask).ok, true);

  const missingAnalysis = task({ result: { status: "completed", summary: "Looks good", agent: "writer", content: "A long enough client deliverable that should fail because it contains no verified analysis package and therefore cannot be considered a verified outcome.".repeat(2), analysisProvided: false } });
  assert.equal(verifyTaskResult(missingAnalysis).ok, false, "writer output without verified analysis must not pass");

  assert.equal(verifyTaskResult(task({ result: { status: "completed", summary: "too short", agent: "writer", content: "tiny", analysisProvided: true } })).ok, false, "short client output must not be treated as verified");
  assert.equal(verifyTaskResult(task({ result: { status: "completed", summary: "wrong agent", agent: "operator", content: "A long enough output that should still fail because it was not produced by the writer agent.".repeat(2), analysisProvided: true }, input: { analysis: {} } })).ok, false, "client content must be produced by the writer agent");

  const analysisTask = task({ kind: "analysis", input: { research: { evidence: [
    { source: "https://one.example", observation: "Source one supports the finding." },
    { source: "https://two.example", observation: "Source two supports the finding." },
  ] } }, result: undefined });
  analysisTask.result = { status: "completed", summary: "forged", analysis: { summary: "A finding", findings: ["A finding"], evidenceReferences: [1], evidenceCount: 1 }, evidenceCount: 1, evidenceReferences: [1], successCriteriaMet: ["analysis verified"] };
  assert.equal(verifyTaskResult(analysisTask).ok, false, "analysis must not be able to under-report authoritative upstream evidence");

  const authoritativeGate = authoritativeDeliveryGate();
  const expectedArtifact = createDeliveryArtifact(deliveryBrief.projectName, deliveryBrief.deliverableType, deliveryContent, "verification");
  const deliveryInput = { projectName: deliveryBrief.projectName, deliverableType: deliveryBrief.deliverableType, content: deliveryContent, qualityGate: authoritativeGate };
  const deliveryTask = task({ kind: "delivery", dependsOnTaskIds: ["writer-1"], input: deliveryInput, result: {
    status: "completed", summary: "valid delivery", qualityGate: authoritativeGate,
    artifact: { ...expectedArtifact },
  } });
  const deliveryState = authoritativeDeliveryState();
  assert.equal(verifyTaskResult(deliveryTask, deliveryState).ok, true, "delivery with unchanged authoritative gate and correctly packaged content may verify");

  const forgedGate = task({ kind: "delivery", dependsOnTaskIds: ["writer-1"], input: deliveryInput, result: {
    status: "completed", summary: "forged gate", qualityGate: { ...authoritativeGate, passed: true, blockers: [{ severity: "high", category: "forged", message: "fabricated blocker" }] },
    artifact: { ...expectedArtifact },
  } });
  assert.equal(verifyTaskResult(forgedGate, deliveryState).ok, false, "delivery must reject a result quality gate that differs from the independently recomputed authoritative gate");

  const forgedContent = task({ kind: "delivery", dependsOnTaskIds: ["writer-1"], input: deliveryInput, result: {
    status: "completed", summary: "forged content", qualityGate: authoritativeGate,
    artifact: { ...expectedArtifact, content: `${expectedArtifact.content} unsupported addition`, byteLength: Buffer.byteLength(`${expectedArtifact.content} unsupported addition`, "utf8") },
  } });
  assert.equal(verifyTaskResult(forgedContent, deliveryState).ok, false, "delivery must reject artifact content that differs from the authoritative packaged deliverable");

  console.log("Outcome pipeline tests passed.");
}

void runOutcomeTests().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
