import type { AtlasTask } from "./core/types";
import { runProspectingWorkflow } from "./workflows/prospecting";

const now = new Date().toISOString();

const task: AtlasTask = {
  id: "discovery-test-001",
  title: "Discover potential clients",
  description:
    "Find businesses that may need website and AI automation services.",
  kind: "prospecting",
  assignedAgent: "prospector",
  priority: "medium",
  status: "pending",
  input: {
    country: "United States",
    industry: "small business",
    service: "website and AI automation",
    keywords: ["business", "website", "automation"],
    limit: 5,
  },
  createdAt: now,
  updatedAt: now,
};

runProspectingWorkflow(task)
  .then((tasks) => {
    console.log("\n=== DISCOVERY TEST COMPLETE ===");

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
    console.error("\n=== DISCOVERY TEST FAILED ===");
    console.error(error);
    process.exitCode = 1;
  });
