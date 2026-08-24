import type { AtlasTask } from "../core/types";

export interface AtlasAgentRunContext {
  fetchImpl?: typeof fetch;
}

export interface AtlasAgent {
  id: string;
  name: string;
  description: string;
  capabilities: string[];
  run(task: AtlasTask, signal?: AbortSignal, context?: AtlasAgentRunContext): Promise<void>;
}

export class AgentRegistry {
  private agents = new Map<string, AtlasAgent>();

  register(agent: AtlasAgent): void {
    if (this.agents.has(agent.id)) {
      throw new Error(`Agent already registered: ${agent.id}`);
    }

    this.agents.set(agent.id, agent);
  }

  unregister(agentId: string): boolean {
    return this.agents.delete(agentId);
  }

  get(agentId: string): AtlasAgent | undefined {
    return this.agents.get(agentId);
  }

  list(): AtlasAgent[] {
    return Array.from(this.agents.values());
  }

  has(agentId: string): boolean {
    return this.agents.has(agentId);
  }
}
