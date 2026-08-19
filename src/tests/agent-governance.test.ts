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

const writerAgent: AtlasAgent = {
  id: "writer",
  name: "Writer",
  description: "Writer test double",
  capabilities: ["content-generation", "revision"],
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
  assert.doesNotThrow(() => assertAgentCanExecuteTask(researchAgent, "client-research"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(writerAgent, "content-generation"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(operatorAgent, "delivery"));
  assert.doesNotThrow(() => assertAgentCanExecuteTask(writerAgent, "general"));

  assert.throws(
    () => assertAgentCanExecuteTask(writerAgent, "research"),
    /capability policy blocked task kind research/,
  );
  assert.throws(
    () => assertAgentCanExecuteTask(researchAgent, "delivery"),
    /capability policy blocked task kind delivery/,
  );

  console.log("ATLAS agent capability governance tests passed.");
}

run();
