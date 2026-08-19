import assert from "node:assert/strict";
import { assertAgentCanExecuteTask, requiredCapabilitiesForTaskKind } from "../core/agent-governance";
import type { AtlasAgent } from "../agents/registry";

const researchAgent: AtlasAgent = {
  id: "researcher",
  name: "Researcher",
  description: "Research test double",
  capabilities: ["research", "evidence-collection"],
  async run(): Promise<void> {},
};

const clientResearchAgent: AtlasAgent = {
  id: "client-researcher",
  name: "Client Researcher",
  description: "Client research test double",
  capabilities: ["research", "client-research", "evidence-collection"],
  async run(): Promise<void> {},
};

const writerAgent: AtlasAgent = {
  id: "writer",
  name: "Writer",
  description: "Writer test double",
  capabilities: ["content-generation", "revision"],
  async run(): Promise<void> {},
};

const analystAgent: AtlasAgent = {
  id: "analyst",
  name: "Analyst",
  description: "Analysis test double",
  capabilities: ["analysis", "qualification", "evaluation"],
  async run(): Promise<void> {},
};

const operatorAgent: AtlasAgent = {
  id: "operator",
  name: "Operator",
  description: "Operator test double",
  capabilities: ["delivery", "artifact-packaging"],
  async run(): Promise<void> {},
};

function run(): void {
  assert.deepEqual(requiredCapabilitiesForTaskKind("research"), ["research"]);
  assert.deepEqual(requiredCapabilitiesForTaskKind("client-research"), ["client-research", "research"]);
  assert.deepEqual(requiredCapabilitiesForTaskKind("general"), []);

  assert.doesNotThrow(() => assertAgentCanExecuteTask(researchAgent, "research"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(clientResearchAgent, "client-research"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(writerAgent, "content-generation"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(operatorAgent, "delivery"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(writerAgent, "general"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(researchAgent, "research", { workflowStage: "research", assignedAgent: "researcher", input: {} }));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(clientResearchAgent, "client-research", { workflowStage: "research", assignedAgent: "client-researcher", input: {} }));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(writerAgent, "content-generation", { workflowStage: "production", assignedAgent: "writer", input: {} }));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(operatorAgent, "delivery", {
    workflowStage: "delivery",
    assignedAgent: "operator",
    input: { qualityVerified: true, adversarialReviewVerified: true, finalVerificationPassed: true },
  }));

  assert.throws(
    () => assertAgentCanExecuteTask(writerAgent, "research"),
    /capability policy blocked task kind research/,
  );
  assert.throws(
    () => assertAgentCanExecuteTask(researchAgent, "client-research"),
    /capability policy blocked task kind client-research.*client-research/,
  );
  assert.throws(
    () => assertAgentCanExecuteTask(researchAgent, "delivery"),
    /capability policy blocked task kind delivery/,
  );
  assert.throws(
    () => assertAgentCanExecuteTask(writerAgent, "content-generation", { workflowStage: "research", assignedAgent: "writer", input: {} }),
    /stage policy blocked/,
  );
  assert.throws(
    () => assertAgentCanExecuteTask(analystAgent, "analysis", { workflowStage: "adversarial_review", assignedAgent: "analyst", input: { producedByAgentId: "analyst" } }),
    /independence policy blocked/,
  );
  assert.throws(
    () => assertAgentCanExecuteTask(operatorAgent, "delivery", { workflowStage: "delivery", assignedAgent: "operator", input: { qualityVerified: true } }),
    /Delivery policy blocked task/,
  );

  console.log("ATLAS agent capability governance tests passed.");
}

run();
