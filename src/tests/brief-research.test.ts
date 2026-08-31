import assert from "node:assert/strict";
import { createResearchAgent } from "../agents/research";
import type { AtlasTask } from "../core/types";

async function run(): Promise<void> {
  const brief = {
    projectName: "Quarterly market report",
    objective: "Understand market positioning and commercial signals relevant to a B2B buyer.",
    requirements: ["Compare competitor pricing and capture evidence from supplied sources"],
    constraints: ["Use only supplied public URLs"],
    audience: "B2B decision maker",
    tone: "Direct and analytical",
    deliverableType: "Research report",
    successCriteria: ["Every material finding has a source-grounded observation"],
    referenceUrls: ["https://example.com"],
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

  const testFetchWebPage = async (url: string) => ({
    url: new URL(url).toString(),
    title: "Example Source",
    text: "Our Pro plan costs $49/month. Enterprise pricing is $199/month. Contact us for a demo. Our workflow automation integrates with existing systems.",
  });

  const testResearchAgent = createResearchAgent(testFetchWebPage);
  await testResearchAgent.run(task);

  assert.equal(task.result?.status, "completed");
  assert.equal(task.result?.researchType, "project-brief");
  assert.equal(task.result?.projectName, brief.projectName);
  assert.equal(Array.isArray(task.result?.sources), true);
  assert.equal(Array.isArray(task.result?.evidence), true);
  assert.equal(task.result?.website, "https://example.com/", "web URLs are normalized through the safe fetch boundary");

  const observations = (task.result?.evidence as Array<{ observation?: string }>).map((item) => item.observation ?? "");
  assert.ok(observations.some((observation) => observation.includes("$49/month")), "source-grounded evidence must preserve exact price facts");
  assert.ok(observations.some((observation) => observation.includes("$199/month")), "source-grounded evidence must preserve multiple distinct price facts");
  assert.ok(observations.every((observation) => !observation.startsWith("The website communicates commercial offerings")), "generic website signals must not replace authoritative brief evidence");

  const invalidTask: AtlasTask = {
    ...task,
    id: crypto.randomUUID(),
    result: undefined,
    input: { brief: { ...brief, successCriteria: [] } },
  };

  await assert.rejects(
    () => testResearchAgent.run(invalidTask),
    /prospectId or a validated input\.brief/,
    "invalid briefs must not enter the brief-research path",
  );

  console.log("Brief research tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
