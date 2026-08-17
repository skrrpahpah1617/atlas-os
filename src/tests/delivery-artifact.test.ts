import assert from "node:assert/strict";
import fs from "node:fs";
import { runBriefOutcomeWorkflow } from "../workflows/brief-outcome";
import { AtlasCore } from "../core/atlas";
import type { AtlasTask } from "../core/types";

function baseTask(overrides: Partial<AtlasTask> = {}): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "Delivery artifact",
    kind: "delivery",
    priority: "high",
    status: "completed",
    missionId: crypto.randomUUID(),
    input: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function run(): Promise<void> {
  const validArtifactContent = "A substantial client-ready report with verified findings and recommendations that is long enough to represent a real deliverable.";
  const validArtifactPath = `/tmp/atlas-delivery-${crypto.randomUUID()}.md`;
  const validArtifactFilename = validArtifactPath.split("/").pop()!;
  fs.writeFileSync(validArtifactPath, `# Market Report\n\n${validArtifactContent}\n`, "utf-8");

  try {
    const validArtifactTask = baseTask({
      result: {
        agent: "operator",
        status: "completed",
        summary: "Delivery artifact created.",
        artifact: {
          id: crypto.randomUUID(),
          missionId: crypto.randomUUID(),
          projectName: "Market Report",
          deliverableType: "report",
          filename: validArtifactFilename,
          path: validArtifactPath,
          content: validArtifactContent,
          createdAt: new Date().toISOString(),
        },
      },
    });

    const { verifyTaskResult } = await import("../core/verifier");
    assert.equal(verifyTaskResult(validArtifactTask).ok, true);

    const missingFile = baseTask({
      result: {
        agent: "operator",
        status: "completed",
        summary: "Delivery artifact created.",
        artifact: {
          filename: "missing.md",
          path: "/tmp/atlas-missing-delivery.md",
          content: validArtifactContent,
        },
      },
    });
    assert.equal(verifyTaskResult(missingFile).ok, false);

    const atlas = new AtlasCore();
    const previousBaseUrl = process.env.ATLAS_LLM_BASE_URL;
    const previousApiKey = process.env.ATLAS_LLM_API_KEY;
    const previousModel = process.env.ATLAS_LLM_MODEL;
    const originalFetch = globalThis.fetch;

    process.env.ATLAS_LLM_BASE_URL = "https://llm.example.test/v1";
    process.env.ATLAS_LLM_API_KEY = "test-key";
    process.env.ATLAS_LLM_MODEL = "test-model";
    globalThis.fetch = (async (_input, _init) =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "This is a substantial, polished client deliverable with specific reasoning, concrete recommendations, and enough detail to represent a genuine output artifact for verification." } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    try {
      const result = await runBriefOutcomeWorkflow({
        projectName: "Delivery Test",
        objective: "Create a concise research-backed market report.",
        requirements: ["Include findings and recommendations"],
        constraints: ["Use only verified public information"],
        audience: "Business decision maker",
        tone: "direct and professional",
        deliverableType: "market report",
        successCriteria: ["Research-backed", "Actionable"],
        referenceUrls: ["https://example.com"],
      }, atlas);

      assert.ok(result.artifactPath);
      assert.equal(fs.existsSync(result.artifactPath), true);
      assert.match(fs.readFileSync(result.artifactPath, "utf-8"), /Delivery Test/);
      assert.equal(atlas.getState().missions?.find((mission) => mission.id === result.missionId)?.status, "completed");
      fs.rmSync(result.artifactPath, { force: true });
    } finally {
      globalThis.fetch = originalFetch;
      if (previousBaseUrl === undefined) delete process.env.ATLAS_LLM_BASE_URL; else process.env.ATLAS_LLM_BASE_URL = previousBaseUrl;
      if (previousApiKey === undefined) delete process.env.ATLAS_LLM_API_KEY; else process.env.ATLAS_LLM_API_KEY = previousApiKey;
      if (previousModel === undefined) delete process.env.ATLAS_LLM_MODEL; else process.env.ATLAS_LLM_MODEL = previousModel;
    }
  } finally {
    fs.rmSync(validArtifactPath, { force: true });
  }

  console.log("Delivery artifact tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
