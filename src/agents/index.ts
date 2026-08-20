import { AgentRegistry } from "./registry";
import { orionAgent } from "./orion";
import { prospectorAgent } from "./prospector";
import { researchAgent } from "./research";
import { clientResearcherAgent } from "./client-researcher";
import { analystAgent } from "./analyst";
import { operatorAgent } from "./operator";
import { writerAgent } from "./writer";

export const agentRegistry = new AgentRegistry();

agentRegistry.register(orionAgent);
agentRegistry.register(prospectorAgent);
agentRegistry.register(researchAgent);
agentRegistry.register(clientResearcherAgent);
agentRegistry.register(analystAgent);
agentRegistry.register(operatorAgent);
agentRegistry.register(writerAgent);
