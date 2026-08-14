import type { AtlasTask } from "./types";
import { routeTask } from "./router";
import { agentRegistry } from "../agents";

export async function executeTask(task: AtlasTask): Promise<void> {
  const route = routeTask(task);
  const agent = agentRegistry.get(route);

  if (!agent) {
    throw new Error(`No agent registered for route: ${route}`);
  }

  await agent.run(task);
}
