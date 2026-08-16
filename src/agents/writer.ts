import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { createConfiguredLlmClient } from "../tools/llm/client";

function stringInput(task: AtlasTask, key: string): string | undefined {
  const value = task.input?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function serializeResearch(task: AtlasTask): string {
  const value = task.input?.research;
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object") return JSON.stringify(value, null, 2);
  return "No separate research package was supplied. Use only facts explicitly present in the brief.";
}

export const writerAgent: AtlasAgent = {
  id: "writer",
  name: "Writer",
  description: "Turns a client brief and verified research into polished, natural deliverables.",
  capabilities: [
    "writing",
    "content-generation",
    "editorial-review",
    "humanized-output",
    "brief-to-deliverable",
  ],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    const brief = stringInput(task, "brief") ?? task.description?.trim();
    if (!brief) throw new Error("Writer requires input.brief or a task description");

    const research = serializeResearch(task);
    const tone = stringInput(task, "tone") ?? "natural, confident, professional, and appropriate for the intended audience";
    const deliverableType = stringInput(task, "deliverableType") ?? "client-ready written deliverable";

    const client = createConfiguredLlmClient();
    const content = await client.complete(
      [
        {
          role: "system",
          content:
            "You are ATLAS's senior editorial writer. Produce original, useful work from the supplied client brief and research. Write naturally and specifically, not like a generic chatbot. Avoid filler, repetitive headings, canned introductions, exaggerated claims, and meta-commentary about being an AI. Preserve facts and source boundaries exactly; never invent research, statistics, quotes, clients, or credentials. Prefer clear human prose, varied sentence rhythm, concrete details, and appropriate judgment. The output should be ready for a human professional to review and deliver.",
        },
        {
          role: "user",
          content: `CLIENT BRIEF:\n${brief}\n\nVERIFIED RESEARCH:\n${research}\n\nREQUESTED DELIVERABLE:\n${deliverableType}\n\nTONE:\n${tone}\n\nProduce only the requested deliverable. Make it specific to this brief and research, fact-grounded, natural, and polished.`,
        },
      ],
      signal,
    );

    task.result = {
      agent: "writer",
      status: "completed",
      objective: task.title,
      deliverableType,
      tone,
      content,
      wordCount: content.split(/\s+/).filter(Boolean).length,
      summary: `Produced a client-ready ${deliverableType.toLowerCase()} from the supplied brief and research.`,
      completedAt: new Date().toISOString(),
    };
  },
};
