import type { AtlasAgentId, AtlasTask } from "./types";

export function routeTask(task: AtlasTask): AtlasAgentId {
  if (task.assignedAgent) return task.assignedAgent;

  switch (task.kind) {
    case "prospecting":
      return "prospector";
    case "client-research":
      return "client-researcher";
    case "research":
    case "summarization":
      return "researcher";
    case "analysis":
    case "qualification":
      return "analyst";
    case "content-generation":
      return "writer";
    case "delivery":
      return "operator";
    case "general":
      return "orion";
  }

  const title = task.title.toLowerCase();
  const description = (task.description ?? "").toLowerCase();
  const content = `${title} ${description}`;

  if (content.includes("qualify") || content.includes("qualification") || content.includes("score prospect") || content.includes("evaluate prospect")) {
    return "analyst";
  }

  if (content.includes("prospect") || content.includes("lead") || content.includes("find clients")) {
    return "prospector";
  }

  if (content.includes("client research") || content.includes("client-research")) {
    return "client-researcher";
  }

  if (content.includes("research") || content.includes("investigate")) {
    return "researcher";
  }

  if (content.includes("write") || content.includes("draft") || content.includes("content") || content.includes("deliverable") || content.includes("humanize")) {
    return "writer";
  }

  if (content.includes("analyze") || content.includes("analysis") || content.includes("compare")) {
    return "analyst";
  }

  if (content.includes("deliver") || content.includes("execute") || content.includes("send")) {
    return "operator";
  }

  return "orion";
}
