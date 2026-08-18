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
  if (typeof value === "string") return { text: value.trim(), evidenceCount: 1 };
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const evidence = Array.isArray(record.evidence) ? record.evidence : [];
    if (evidence.length < 1) throw new Error("Writer requires research containing verified evidence");
    return { text: JSON.stringify(value, null, 2), evidenceCount: evidence.length };
  }
  throw new Error("Writer requires a usable verified research package");
}

export const writerAgent: AtlasAgent = {
  id: "writer",
  name: "Writer",
  description: "Turns a client brief, verified research, and evidence-backed analysis into polished, natural deliverables and bounded revisions.",
  capabilities: ["writing", "content-generation", "editorial-review", "humanized-output", "brief-to-deliverable", "quality-revision"],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    const brief = inputText(task, "brief") ?? task.description?.trim();
    if (!brief) throw new Error("Writer requires input.brief or a task description");
    const research = serializeResearch(task);
    const tone = inputText(task, "tone") ?? "natural, confident, professional, and appropriate for the intended audience";
    const deliverableType = inputText(task, "deliverableType") ?? "client-ready written deliverable";
    const analysis = inputText(task, "analysis") ?? "No separate analysis was supplied; use only the verified research.";
    const hasAnalysis = analysis !== "No separate analysis was supplied; use only the verified research.";
    const previousContent = inputText(task, "previousContent");
    const revisionInstructions = Array.isArray(task.input?.revisionInstructions)
      ? task.input.revisionInstructions.filter((item): item is string => typeof item === "string" && item.trim()).join("\n- ")
      : "";
    const revisionAttempt = typeof task.input?.revisionAttempt === "number" ? task.input.revisionAttempt : 0;

    const client = createConfiguredLlmClient();
    const revisionContext = previousContent
      ? `\n\nPREVIOUS DELIVERABLE:\n${previousContent}\n\nINDEPENDENT QA FINDINGS THAT MUST BE FIXED:\n- ${revisionInstructions || "Re-evaluate the previous deliverable against every requirement and improve any weakness you find."}\n\nThis is bounded revision attempt ${revisionAttempt}. Preserve correct verified facts while fixing the identified defects. Do not merely paraphrase the previous output.`
      : "";
    const content = await client.complete([
      { role: "system", content: "You are ATLAS's senior editorial writer. Produce original, useful work from the supplied client brief, verified research, and evidence-backed analysis. Write naturally and specifically, not like a generic chatbot. Avoid filler, repetitive headings, canned introductions, exaggerated claims, and meta-commentary about being an AI. Preserve facts and source boundaries exactly; never invent research, statistics, quotes, clients, or credentials. Treat analysis as synthesis, not as permission to create unsupported facts. When revising, act on the independent QA findings rather than defending the previous draft. The output should be ready for a human professional to review and deliver." },
      { role: "user", content: `CLIENT BRIEF:\n${brief}\n\nVERIFIED RESEARCH:\n${research.text}\n\nEVIDENCE-BACKED ANALYSIS:\n${analysis}\n\nREQUESTED DELIVERABLE:\n${deliverableType}\n\nTONE:\n${tone}${revisionContext}\n\nProduce only the requested deliverable. Make it specific to this brief, research, and analysis; fact-grounded, natural, complete, and polished.` },
    ], signal);

    task.result = {
      agent: "writer", status: "completed", objective: task.title, deliverableType, tone, content,
      wordCount: content.split(/\s+/).filter(Boolean).length, researchEvidenceCount: research.evidenceCount,
      analysisProvided: hasAnalysis,
      revisionAttempt,
      revisedFromPrevious: Boolean(previousContent),
      successCriteriaMet: ["client deliverable produced"],
      summary: previousContent
        ? `Revised the client-ready ${deliverableType.toLowerCase()} using independent quality findings.`
        : `Produced a client-ready ${deliverableType.toLowerCase()} from the supplied brief, verified research, and analysis.`,
      completedAt: new Date().toISOString(),
    };
  },
};