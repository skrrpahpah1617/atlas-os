import type { AtlasTask } from "../core/types";
import { executeTask } from "../core/executor";

export async function runProspectingWorkflow(
  discoveryTask: AtlasTask,
): Promise<AtlasTask[]> {
  const completedTasks: AtlasTask[] = [];

  await executeTask(discoveryTask);
  completedTasks.push(discoveryTask);

  const result = discoveryTask.result;

  if (!result) {
    throw new Error("Prospector completed without a result.");
  }

  const prospects = Array.isArray(result.prospects)
    ? result.prospects
    : [];

  for (const prospect of prospects) {
    if (
      typeof prospect !== "object" ||
      prospect === null ||
      !("id" in prospect)
    ) {
      continue;
    }

    const prospectId = (prospect as { id: unknown }).id;

    if (typeof prospectId !== "string") {
      continue;
    }

    const now = new Date().toISOString();

    const analysisTask: AtlasTask = {
      id: crypto.randomUUID(),
      title: `Qualify prospect ${prospectId}`,
      description:
        "Evaluate the discovered prospect for commercial fit and outreach priority.",
      kind: "qualification",
      assignedAgent: "analyst",
      priority: "medium",
      status: "pending",
      input: {
        prospectId,
      },
      createdAt: now,
      updatedAt: now,
    };

    await executeTask(analysisTask);
    completedTasks.push(analysisTask);
  }

  return completedTasks;
}
