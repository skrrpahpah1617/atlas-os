import assert from "node:assert/strict";
import { routeTask } from "../core/router";
import type { AtlasTask } from "../core/types";

function task(kind?: AtlasTask["kind"], title = "Task", description = ""): AtlasTask {
  return {
    id: "task-1",
    title,
    description,
    kind,
    priority: "medium",
    status: "pending",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function run(): void {
  assert.equal(routeTask(task("client-research")), "client-researcher");
  assert.equal(routeTask(task(undefined, "Client research", "Research this client")), "client-researcher");
  assert.equal(routeTask(task("research")), "researcher");
  assert.equal(routeTask(task("prospecting")), "prospector");
  assert.equal(routeTask({ ...task("client-research"), assignedAgent: "researcher" }), "researcher");
}

run();
console.log("Router client-research authorization tests passed.");
