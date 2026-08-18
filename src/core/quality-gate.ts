import type { AtlasProjectBrief } from "./brief";
import type { AnalysisPackage, EvidenceItem } from "./analysis";

export type QualitySeverity = "critical" | "high" | "medium";

export interface QualityIssue {
  severity: QualitySeverity;
  category: string;
  message: string;
}

export interface QualityCheck {
  name: string;
  passed: boolean;
  blocking: boolean;
  detail: string;
}

export interface DeliverableQualityReport {
  passed: boolean;
  blockers: QualityIssue[];
  warnings: QualityIssue[];
  checks: QualityCheck[];
  revisionInstructions: string[];
  evaluatedAt: string;
  revisionAttempt: number;
}

export interface DeliverableQualityInput {
  brief: AtlasProjectBrief;
  content: string;
  research: { evidence?: EvidenceItem[] };
  analysis: AnalysisPackage;
  revisionAttempt?: number;
}

const FILLER_PATTERNS = [
  /as an ai language model/i,
  /in today's (?:fast[- ]paced|ever[- ]changing) world/i,
  /it's important to note/i,
  /delve into/i,
  /leverage synergies/i,
];

const STOP_WORDS = new Set(["about", "after", "also", "been", "being", "from", "have", "into", "more", "that", "their", "there", "these", "they", "this", "through", "with", "would", "your"]);

function tokens(value: string): string[] {
  return value.toLowerCase().replace(/https?:\/\/[^\s)]+/g, " ").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((token) => token.length >= 4 && !STOP_WORDS.has(token));
}

function coverage(expected: string, content: string): number {
  const required = [...new Set(tokens(expected))];
  if (required.length === 0) return 1;
  const body = new Set(tokens(content));
  return required.filter((token) => body.has(token)).length / required.length;
}

function sourceHost(source: string): string {
  try { return new URL(source).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
}

function evidenceCoverage(evidence: EvidenceItem[], content: string): number {
  if (evidence.length === 0) return 0;
  const covered = evidence.filter((item) => {
    const observation = typeof item.observation === "string" ? item.observation : "";
    if (!observation.trim()) return false;
    const observationCoverage = coverage(observation, content);
    const source = typeof item.source === "string" ? sourceHost(item.source) : "";
    const sourceMentioned = source ? content.toLowerCase().includes(source) : false;
    return observationCoverage >= 0.5 || sourceMentioned;
  }).length;
  return covered / evidence.length;
}

export function evaluateDeliverable(input: DeliverableQualityInput): DeliverableQualityReport {
  const content = input.content.trim();
  const blockers: QualityIssue[] = [];
  const warnings: QualityIssue[] = [];
  const checks: QualityCheck[] = [];
  const revisionInstructions: string[] = [];
  const check = (name: string, passed: boolean, blocking: boolean, detail: string): void => checks.push({ name, passed, blocking, detail });
  const block = (severity: QualitySeverity, category: string, message: string, instruction: string): void => {
    blockers.push({ severity, category, message });
    revisionInstructions.push(instruction);
  };

  const substantial = content.length >= 100 && tokens(content).length >= 60;
  check("substantial output", substantial, true, substantial ? "Output is substantial." : "Output is too short or too sparse.");
  if (!substantial) block("critical", "completeness", "Deliverable is not substantial enough for customer delivery.", "Expand the deliverable with complete, useful work; do not add filler.");

  const missingRequirements = input.brief.requirements.filter((item) => coverage(item, content) < 0.6);
  const requirementsPassed = missingRequirements.length === 0;
  check("requirement coverage", requirementsPassed, true, requirementsPassed ? "All explicit requirements are represented." : `Missing requirements: ${missingRequirements.join(" | ")}`);
  if (!requirementsPassed) block("critical", "requirements", `Missing requirements: ${missingRequirements.join(" | ")}`, `Address every missing requirement explicitly: ${missingRequirements.join("; ")}`);

  const unmetCriteria = input.brief.successCriteria.filter((item) => coverage(item, content) < 0.6);
  const criteriaPassed = unmetCriteria.length === 0;
  check("success criteria coverage", criteriaPassed, true, criteriaPassed ? "All explicit success criteria are represented." : `Unmet criteria: ${unmetCriteria.join(" | ")}`);
  if (!criteriaPassed) block("critical", "success-criteria", `Unmet success criteria: ${unmetCriteria.join(" | ")}`, `Make these success criteria demonstrably true: ${unmetCriteria.join("; ")}`);

  const evidence = Array.isArray(input.research.evidence) ? input.research.evidence : [];
  const evidencePassed = evidence.length > 0 && evidenceCoverage(evidence, content) >= Math.max(0.5, 1 / evidence.length);
  check("evidence traceability", evidencePassed, true, evidencePassed ? "Output is materially traceable to supplied evidence." : "Evidence support cannot be established for the output.");
  if (!evidencePassed) block("critical", "evidence", "Material output is not sufficiently traceable to verified evidence.", "Ground material conclusions in the supplied evidence and avoid unsupported claims.");

  const analysisPassed = input.analysis.evidenceCount > 0 && input.analysis.findings.length > 0 && input.analysis.evidenceReferences.length > 0;
  check("analysis integrity", analysisPassed, true, analysisPassed ? "A non-empty evidence-backed analysis package is present." : "Analysis is missing or invalid.");
  if (!analysisPassed) block("critical", "analysis", "A valid evidence-backed analysis package is required.", "Use only verified analysis and do not invent unsupported conclusions.");

  const placeholders = /\b(?:TODO|TBD|PLACEHOLDER|INSERT\s+(?:NAME|TEXT|LINK))\b|\[(?:your|insert)\s+[^\]]+\]/i.test(content);
  check("placeholder-free", !placeholders, true, placeholders ? "Unresolved placeholder text detected." : "No unresolved placeholders detected.");
  if (placeholders) block("critical", "finish", "Unresolved placeholder text is present.", "Remove every unresolved placeholder or replace it with verified project-specific content.");

  const filler = FILLER_PATTERNS.some((pattern) => pattern.test(content));
  check("natural writing", !filler, true, filler ? "Canned AI-style filler detected." : "No targeted canned filler patterns detected.");
  if (filler) block("high", "writing-quality", "The output contains generic AI-style filler.", "Rewrite generic passages into specific, direct, client-useful language.");

  const audiencePassed = !input.brief.audience || coverage(input.brief.audience, content) >= 0.2;
  check("audience relevance", audiencePassed, false, audiencePassed ? "Audience context is represented." : "Audience relevance is weak under the deterministic heuristic.");
  if (!audiencePassed) {
    warnings.push({ severity: "medium", category: "audience", message: `Audience relevance is weak for ${input.brief.audience}.` });
    revisionInstructions.push(`Make the deliverable clearly useful for the intended audience: ${input.brief.audience}.`);
  }

  const tonePassed = !input.brief.tone || coverage(input.brief.tone, content) >= 0.2;
  check("tone alignment", tonePassed, false, tonePassed ? "Tone context is represented." : "Tone alignment is weak under the deterministic heuristic.");
  if (!tonePassed) {
    warnings.push({ severity: "medium", category: "tone", message: `Tone alignment is weak for ${input.brief.tone}.` });
    revisionInstructions.push(`Revise the voice to fit the requested tone: ${input.brief.tone}.`);
  }

  const passed = blockers.length === 0;
  return {
    passed,
    blockers,
    warnings,
    checks,
    revisionInstructions: [...new Set(revisionInstructions)],
    evaluatedAt: new Date().toISOString(),
    revisionAttempt: input.revisionAttempt ?? 0,
  };
}
