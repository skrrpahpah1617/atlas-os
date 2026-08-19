import type { AtlasAgent } from "../agents/registry";
import type { AtlasTaskKind } from "./types";

const TASK_CAPABILITIES: Partial<Record<AtlasTaskKind, string[]>> = {
  research: ["research"],
  analysis: ["analysis"],
  prospecting: ["prospecting"],
  "client-research": ["client-research", "research"],
  qualification: ["qualification"],
  "content-generation": ["content-generation"],
  delivery: ["delivery"],
};

export function requiredCapabilitiesForTaskKind(kind?: AtlasTaskKind): string[] {
  return kind ? [...(TASK_CAPABILITIES[kind] ?? [])] : [];
}

export function assertAgentCanExecuteTask(agent: AtlasAgent, kind?: AtlasTaskKind): void {
  const required = requiredCapabilitiesForTaskKind(kind);
  if (required.length === 0) return;

  const capabilities = new Set(agent.capabilities.map((capability) => capability.trim().toLowerCase()));
  if (required.some((capability) => capabilities.has(capability.toLowerCase()))) return;

  throw new Error(
    `Agent capability policy blocked task kind ${kind}: ${agent.id} lacks required capability (${required.join(" or ")}).`,
  );
}
