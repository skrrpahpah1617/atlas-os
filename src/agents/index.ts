import { AgentRegistry } from "./registry";
import { researchAgent } from "./research";

export const agentRegistry = new AgentRegistry();

agentRegistry.register(researchAgent);
