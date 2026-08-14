import { executeTask } from "./core/executor";

const task = {
  id: "test-001",
  title: "Research AI agent systems",
  description: "Research current AI agent architectures",
  priority: "medium" as const,
  status: "pending" as const,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

executeTask(task)
  .then(() => console.log("Task executed successfully"))
  .catch((error) => console.error("Task execution failed:", error));
