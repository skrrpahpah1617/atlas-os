import type { AtlasTask } from "./core/types";
import { runProspectingWorkflow } from "./workflows/prospecting";

const now = new Date().toISOString();

const task: AtlasTask = {
  id: "workflow-001",
  title: "Discover potential clients",
  description:
    "Inspect the supplied public websites and create structured prospect records.",
  kind: "prospecting",
  assignedAgent: "prospector",
  priority: "medium",
  status: "pending",
  input: {
    candidates: [
      {
        url: "https://example.com",
        source: "workflow-test",
      },
    ],
  },
  createdAt: now,
  updatedAt: now,
};

runProspectingWorkflow(task)
  .then((tasks) => {
    console.log("\n=== WORKFLOW COMPLETE ===");

    for (const completedTask of tasks) {
      console.log(`\nTask: ${completedTask.title}`);
      console.log(`Agent: ${completedTask.assignedAgent ?? "none"}`);
      console.log(`Status: ${completedTask.status}`);
      console.log(
        JSON.stringify(completedTask.result, null, 2),
      );
    }
  })
  .catch((error) => {
    console.error("\n=== WORKFLOW FAILED ===");
    console.error(error);
  });
