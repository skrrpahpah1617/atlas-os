import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { createConfiguredLlmClient } from "../tools/llm/client";

function inputText(task: AtlasTask, key: string): string | undefined {
  const value = task.input?.[key];
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object") return JSON.stringify(value, null, 2);
  return undefined;
}

function serializeResearch(task: AtlasTask): { text: string; evidenceCount: number } {
  const value = task.input?.research;
  if (!value) throw new Error("Writer requires verified research from the research stage");
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) throw new Error("Writer requires non-empty verified research");
    return { text, evidenceCount: 1 };
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const evidence = Array.isArray(record.evidence) ? record.evidence : [];
    if (evidence.length < 1) throw new Error("Writer requires research containing verified evidence");
    return { text: JSON.stringify(value, null, 2), evidenceCount: evidence.length };
  }
  throw new Error("Writer requires a usable verified research package");
}

function serializeAnalysis(task: AtlasTask): string {
  const value = task.input?.analysis;
  if (!value || typeof value !== "object") throw new Error("Writer requires a verified analysis package from the analysis stage");
  const record = value as Record<string, unknown>;
  if (typeof record.analysis !== "string" || record.analysis.trim().length < 100) throw new Error("Writer requires substantial verified analysis");
  if (typeof record.evidenceCount !== "number" || record.evidenceCount < 1) throw new Error("Writer requires analysis backed by verified evidence");
  return JSON.stringify(value, null, 2);
}

export const writerAgent: AtlasAgent = {
  id: "writer",
  name: "Writer",
  description: "Turns a client brief, verified research, and verified analysis into polished, natural deliverables.",
  capabilities: ["writing", "content-generation", "editorial-review", "humanized-output", "brief-to-deliverable"],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    const brief = inputText(task, "brief") ?? task.description?.trim();
    if (!brief) throw new Error("Writer requires input.brief or a task description");
    const research = serializeResearch(task);
    const analysis = serializeAnalysis(task);
    const tone = inputText(task, "tone") ?? "natural, confident, professional, and appropriate for the intended audience";
    const deliverableType = inputText(task, "deliverableType") ?? "client-ready written deliverable";

    const client = createConfiguredLlmClient();
    const content = await client.complete(
      [
        { role: "system", content: "You are ATLAS's senior editorial writer. Produce original, useful work from the supplied client brief, verified research, and verified analysis. Write naturally and specifically, not like a generic chatbot. Avoid filler, repetitive headings, canned introductions, exaggerated claims, and meta-commentary about being an AI. Preserve facts and source boundaries exactly; never invent research, statistics, quotes, clients, or credentials. Treat the analysis as synthesis, not as permission to introduce unsupported facts. Prefer clear human prose, varied sentence rhythm, concrete details, and appropriate judgment. The output should be ready for a human professional to review and deliver." },
        { role: "user", content: `CLIENT BRIEF:\n${brief}\n\nVERIFIED RESEARCH:\n${research.text}\n\nVERIFIED ANALYSIS:\n${analysis}\n\nREQUESTED DELIVERABLE:\n${deliverableType}\n\nTONE:\n${tone}\n\nProduce only the requested deliverable. Make it specific to this brief, research, and analysis; fact-grounded, natural, and polished.` },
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
      researchEvidenceCount: research.evidenceCount,
      analysisEvidenceCount: Number((task.input?.analysis as Record<string, unknown>).evidenceCount),
      successCriteriaMet: ["client deliverable produced"],
      summary: `Produced a client-ready ${deliverableType.toLowerCase()} from the supplied brief, verified research, and verified analysis.`,
      completedAt: new Date().toISOString(),
    };
  },
};
