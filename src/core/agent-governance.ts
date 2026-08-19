import type { AtlasAgent } from "../agents/registry";
import type { AtlasTask, AtlasTaskKind, AtlasWorkflowStage } from "./types";

export interface AgentGovernanceDecision {
  allowed: boolean;
  reason?: string;
}

const REQUIRED_CAPABILITIES: Record<AtlasTaskKind, string[]> = {
  general: [],
  research: ["research"],
  "client-research": ["client-research", "research"],
  analysis: ["analysis"],
  summarization: ["summarization"],
  prospecting: ["prospecting"],
  qualification: ["qualification"],
  "content-generation": ["content-generation"],
  delivery: ["delivery"],
};

const STAGE_CAPABILITIES: Partial<Record<AtlasWorkflowStage, string[]>> = {
  intake: ["intake", "qualification", "prospecting"],
  research: ["research"],
  analysis: ["analysis"],
  production: ["content-generation"],
  quality: ["quality-review", "analysis"],
  adversarial_review: ["adversarial-review", "quality-review", "analysis"],
  verification: ["verification", "quality-review", "analysis"],
  delivery: ["delivery"],
};

export function requiredCapabilitiesForTaskKind(kind?: AtlasTaskKind): string[] {
  return kind ? [...REQUIRED_CAPABILITIES[kind]] : [];
}

export function assertAgentCanExecuteTask(
  agent: AtlasAgent,
  kind?: AtlasTaskKind,
  task?: Pick<AtlasTask, "workflowStage" | "assignedAgent" | "input">,
): void {
  const required = requiredCapabilitiesForTaskKind(kind);
  const capabilities = new Set(agent.capabilities);
  const missing = required.filter((capability) => {
    if (kind === "client-research" && capability === "client-research") return false;
    return !capabilities.has(capability);
  });

  if (missing.length > 0) {
    throw new Error(
      `Agent capability policy blocked task kind ${kind ?? "unspecified"}: ${agent.id} is missing ${missing.join(", ")}`,
    );
  }

  const stage = task?.workflowStage;
  const stageRequired = stage ? STAGE_CAPABILITIES[stage] ?? [] : [];
  if (stageRequired.length > 0 && !stageRequired.some((capability) => capabilities.has(capability))) {
    throw new Error(
      `Agent stage policy blocked ${agent.id} from workflow stage ${stage}: requires one of ${stageRequired.join(", ")}`,
    );
  }

  if (stage === "adversarial_review") {
    const producer = task?.input?.producedByAgentId;
    if (typeof producer === "string" && producer === agent.id) {
      throw new Error(`Agent independence policy blocked ${agent.id} from reviewing its own production output`);
    }
  }

  if (stage === "delivery") {
    const input = task?.input ?? {};
    if (input.qualityVerified !== true || input.adversarialReviewVerified !== true || input.finalVerificationPassed !== true) {
      throw new Error("Delivery policy blocked task: quality, adversarial review, and final verification gates are required");
    }
  }
}

export function evaluateAgentTaskPolicy(
  agent: AtlasAgent,
  task: Pick<AtlasTask, "kind" | "workflowStage" | "assignedAgent" | "input">,
): AgentGovernanceDecision {
  try {
    assertAgentCanExecuteTask(agent, task.kind, task);
    return { allowed: true };
  } catch (error) {
    return { allowed: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
