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

function parseRecord(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function buildZeroCostDraft(
  briefText: string,
  researchText: string,
  analysisText: string,
  deliverableType: string,
  tone: string,
  previousContent?: string,
  revisionInstructions?: string,
): string {
  const brief = parseRecord(briefText);
  const research = parseRecord(researchText);
  const analysisRecord = parseRecord(analysisText);
  const analysis = analysisRecord.analysis && typeof analysisRecord.analysis === "object"
    ? analysisRecord.analysis as Record<string, unknown>
    : analysisRecord;
  const requirements = Array.isArray(brief.requirements) ? brief.requirements.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
  const criteria = Array.isArray(brief.successCriteria) ? brief.successCriteria.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
  const evidence = Array.isArray(research.evidence) ? research.evidence.filter((item): item is Record<string, unknown> => item !== null && typeof item === "object") : [];
  const findings = Array.isArray(analysis.findings) ? analysis.findings.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
  const objective = typeof brief.objective === "string" ? brief.objective : "Complete the client objective using the supplied verified evidence.";
  const audience = typeof brief.audience === "string" ? brief.audience : "the intended audience";
  const constraints = Array.isArray(brief.constraints) ? brief.constraints.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];

  const evidenceSection = evidence.map((item, index) => {
    const source = typeof item.source === "string" ? item.source : "source not supplied";
    const observation = typeof item.observation === "string" ? item.observation : "No observation supplied.";
    const relevance = typeof item.relevance === "string" ? item.relevance : "relevance not specified";
    return `${index + 1}. **Verified observation:** ${observation}\n   **Relevance:** ${relevance}\n   **Source:** ${source}`;
  }).join("\n");

  const requirementsSection = requirements.map((item) => `- ${item}`).join("\n");
  const criteriaSection = criteria.map((item) => `- ${item}`).join("\n");
  const findingsSection = findings.map((item, index) => `${index + 1}. ${item}`).join("\n");
  const constraintSection = constraints.length > 0 ? constraints.map((item) => `- ${item}`).join("\n") : "- No additional constraints were supplied.";
  const revisionSection = previousContent && revisionInstructions
    ? `\n\n## Revision focus\nThis is a bounded revision. The previous draft was rejected by independent review. Address these findings directly without introducing new facts:\n- ${revisionInstructions}`
    : "";

  return `# ${deliverableType}\n\n## Purpose\nThis ${deliverableType} addresses the client objective: ${objective}\n\nThe intended audience is ${audience}. The tone is ${tone}. This version is produced from the verified research and evidence-backed analysis available to ATLAS; it does not introduce unsupported facts, statistics, quotes, credentials, or customer claims.\n\n## Verified findings\n${findingsSection || "1. The supplied analysis did not provide a separate finding beyond the verified research package."}\n\n## Evidence\n${evidenceSection || "No verified evidence was available; delivery should remain blocked until evidence is supplied."}\n\n## Requirements addressed\n${requirementsSection || "- No explicit requirements were supplied."}\n\n## Success criteria\n${criteriaSection || "- No explicit success criteria were supplied."}\n\n## Practical recommendations\nBased only on the verified findings above, the following actions are appropriate for the stated objective:\n1. Use the supplied evidence to evaluate the requirements above before making a consequential decision.\n2. Prioritize actions that can be tested against the cited observations without assuming facts that are not present in the evidence.\n3. Keep any material claim, number, market statement, or customer-specific assertion within the verified evidence boundary.\n\n## Constraints\n${constraintSection}\n\n## Verification note\nThis document is a zero-cost deterministic fallback. It intentionally organizes verified material rather than inventing missing information. Independent quality and customer review remain mandatory before delivery.${revisionSection}`;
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
    const previousContent = inputText(task, "previousContent");
    const revisionAttempt = typeof task.input?.revisionAttempt === "number" ? task.input.revisionAttempt : 0;
    const revisionInstructions = Array.isArray(task.input?.revisionInstructions)
      ? task.input.revisionInstructions.filter((item): item is string => typeof item === "string" && item.trim().length > 0).join("\n- ")
      : "";
    const revisionContext = previousContent
      ? `\n\nPREVIOUS DELIVERABLE:\n${previousContent}\n\nINDEPENDENT QUALITY FINDINGS TO FIX:\n- ${revisionInstructions || "Re-evaluate the previous deliverable against every requirement and improve concrete weaknesses."}\n\nThis is bounded revision attempt ${revisionAttempt}. Preserve verified facts while fixing the identified defects. Do not merely paraphrase the previous output.`
      : "";

    let content: string;
    let generationMode: "configured-provider" | "zero-cost-deterministic" = "zero-cost-deterministic";
    let modelCalls = 0;
    let estimatedCostUsd = 0;
    const allowExternalModel = task.input?.allowExternalModel === true;

    if (allowExternalModel) {
      try {
        const client = createConfiguredLlmClient();
        content = await client.complete([
          { role: "system", content: "You are ATLAS's senior editorial writer. Produce original, useful work from the supplied client brief, verified research, and evidence-backed analysis. Write naturally and specifically, not like a generic chatbot. Avoid filler, repetitive headings, canned introductions, exaggerated claims, and meta-commentary about being an AI. Preserve facts and source boundaries exactly; never invent research, statistics, quotes, clients, or credentials. Treat analysis as synthesis, not as permission to create unsupported facts. When revising, act on independent quality findings instead of defending the previous draft. The output should be ready for a human professional to review and deliver." },
          { role: "user", content: `CLIENT BRIEF:\n${brief}\n\nVERIFIED RESEARCH:\n${research.text}\n\nEVIDENCE-BACKED ANALYSIS:\n${analysis}\n\nREQUESTED DELIVERABLE:\n${deliverableType}\n\nTONE:\n${tone}${revisionContext}\n\nProduce only the requested deliverable. Make it specific to this brief, research, and analysis; fact-grounded, natural, complete, and polished.` },
        ], signal);
        generationMode = "configured-provider";
        modelCalls = 1;
        const estimate = task.input?.resourceEstimate;
        if (estimate && typeof estimate === "object" && typeof (estimate as Record<string, unknown>).estimatedCostUsd === "number") {
          estimatedCostUsd = Math.max(0, (estimate as Record<string, number>).estimatedCostUsd);
        }
      } catch (error) {
        if (!(error instanceof Error) || !/ATLAS_LLM_BASE_URL|ATLAS_LLM_API_KEY|ATLAS_LLM_MODEL/.test(error.message)) throw error;
        content = buildZeroCostDraft(brief, research.text, analysis, deliverableType, tone, previousContent, revisionInstructions);
      }
    } else {
      content = buildZeroCostDraft(brief, research.text, analysis, deliverableType, tone, previousContent, revisionInstructions);
    }

    task.result = {
      agent: "writer", status: "completed", objective: task.title, deliverableType, tone, content,
      wordCount: content.split(/\s+/).filter(Boolean).length, researchEvidenceCount: research.evidenceCount,
      analysisProvided: analysis !== "No separate analysis was supplied; use only the verified research.",
      revisionAttempt, revisedFromPrevious: Boolean(previousContent), generationMode,
      resourceUsage: { modelCalls, toolCalls: 0, externalRequests: 0, retries: 0, runtimeMs: 0, estimatedCostUsd },
      successCriteriaMet: ["client deliverable produced"],
      summary: previousContent
        ? `Revised the client-ready ${deliverableType.toLowerCase()} using independent quality findings.`
        : `Produced a client-ready ${deliverableType.toLowerCase()} from the supplied brief, verified research, and analysis.`,
      completedAt: new Date().toISOString(),
    };
  },
};
