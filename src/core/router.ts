import type { AtlasAgentId, AtlasTask } from "./types";

export function routeTask(task: AtlasTask): AtlasAgentId {
  // Explicit assignment always wins.
  if (task.assignedAgent) {
    return task.assignedAgent;
  }

  // Explicit task kind is the next strongest signal.
  switch (task.kind) {
    case "prospecting":
    case "client-research":
      return "prospector";

    case "research":
    case "summarization":
      return "researcher";

    case "analysis":
    case "qualification":
      return "analyst";

    case "delivery":
      return "operator";

    case "general":
      return "orion";
  }

  // Fall back to content-based routing.
  const title = task.title.toLowerCase();
  const description = (task.description ?? "").toLowerCase();
  const content = `${title} ${description}`;

  if (
    content.includes("qualify") ||
    content.includes("qualification") ||
    content.includes("score prospect") ||
    content.includes("evaluate prospect")
  ) {
    return "analyst";
  }

  if (
    content.includes("prospect") ||
    content.includes("lead") ||
    content.includes("find clients")
  ) {
    return "prospector";
  }

  if (
    content.includes("research") ||
    content.includes("investigate")
  ) {
    return "researcher";
  }

  if (
    content.includes("analyze") ||
    content.includes("analysis") ||
    content.includes("compare")
  ) {
    return "analyst";
  }

  if (
    content.includes("deliver") ||
    content.includes("execute") ||
    content.includes("send")
  ) {
    return "operator";
  }

  return "orion";
}
