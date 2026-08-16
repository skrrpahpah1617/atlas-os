import type { AtlasTask } from "./types";
import { AtlasCore } from "./atlas";

export const atlas = new AtlasCore();

export async function executeTask(
  task: AtlasTask,
): Promise<void> {
  const workerId = `executor-${crypto.randomUUID()}`;
  const created = atlas.createTask(
    task.title,
    task.description ?? "",
    task.priority,
    {
      missionId: task.missionId,
      kind: task.kind,
      assignedAgent: task.assignedAgent,
      input: task.input,
    },
  );

  task.id = created.id;
  task.missionId = created.missionId;
  task.status = created.status;
  task.createdAt = created.createdAt;
  task.updatedAt = created.updatedAt;

  const claimed = atlas.claimTask(created.id, workerId);
  if (!claimed) {
    throw new Error(`Task could not be claimed for execution: ${created.id}`);
  }

  await atlas.executeTask(claimed, workerId);

  const completed = atlas
    .getState()
    .tasks
    .find((item) => item.id === created.id);

  if (!completed) {
    throw new Error(
      `Task disappeared during execution: ${created.id}`,
    );
  }

  Object.assign(task, completed);
}
