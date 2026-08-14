import type { AtlasTask } from "./types";

export function routeTask(task: AtlasTask): string {
  const title = task.title.toLowerCase();
  const description = (task.description ?? "").toLowerCase();
  const content = `${title} ${description}`;

  if (
    content.includes("research") ||
    content.includes("find") ||
    content.includes("investigate")
  ) {
    return "research";
  }

  if (
    content.includes("analyze") ||
    content.includes("analysis") ||
    content.includes("compare")
  ) {
    return "analysis";
  }

  if (
    content.includes("summarize") ||
    content.includes("summary")
  ) {
    return "summarization";
  }

  return "general";
}
