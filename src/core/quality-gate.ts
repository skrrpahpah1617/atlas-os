import type { AtlasProjectBrief } from "./brief";
import type { AnalysisPackage, EvidenceItem } from "./analysis";

export type QualitySeverity = "critical" | "high" | "medium" | "low";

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
  score: number;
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

const STOP_WORDS = new Set([
  "about", "after", "also", "been", "being", "from", "have", "into", "more", "that", "their", "there", "these", "they", "this", "through", "with", "would", "your",
]);

const FILLER_PATTERNS = [
  /as an ai language model/i,
  /in today's (?:fast[- ]paced|ever[- ]changing) world/i,
  /it's important to note/i,
  /in conclusion/i,
  /delve into/i,
  /game[- ]changer/i,
  /leverage synergies/i,
];

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/https?:\/\/[^\s)]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !STOP_WORDS.has(token));
}

function coverage(criterion: string, content: string): number {
  const phrase = criterion.trim().toLowerCase();
  if (!phrase) return 1;
  if (content.toLowerCase().includes(phrase)) return 1;
  const required = [...new Set(tokens(criterion))];
  if (required.length === 0) return 1;
  const body = new Set(tokens(content));
  return required.filter((token) => body.has(token)).length / required.length;
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function evidenceCoverage(evidence: EvidenceItem[], content: string): number {
  if (evidence.length === 0) return 0;
  const body = new Set(tokens(content));
  const covered = evidence.filter((item) => {
    const observationTokens = [...new Set(tokens(item.observation ?? ""))];
    if (observationTokens.length === 0) return false;
    const overlap = observationTokens.filter((token) => body.has(token)).length / observationTokens.length;
    const source = typeof item.source === "string" ? hostname(item.source) : "";
    return overlap >= 0.2 || (source !== "" && content.toLowerCase().includes(source));
  }).length;
  return covered / evidence.length;
}

export function evaluateDeliverable(input: DeliverableQualityInput): DeliverableQualityReport {
  const content = input.content.trim();
  const blockers: QualityIssue[] = [];
  const warnings: QualityIssue[] = [];
  const checks: QualityCheck[] = [];
  const revisionInstructions: string[] = [];

  const addCheck = (name: string, passed: boolean, blocking: boolean, detail: string): void => {
    checks.push({ name, passed, blocking, detail });
  };

  const substantial = content.length >= 100 && tokens(content).length >= 60;
  addCheck("substantial output", substantial, true, substantial ? "Deliverable has substantial content." : "Deliverable is too short to be customer-ready.");
  if (!substantial) {
    blockers.push({ severity: "critical", category: "completeness", message: "Deliverable is too short or contains too little substantive text." });
    revisionInstructions.push("Expand the deliverable into complete, useful work; do not add filler merely to increase length.");
  }

  const requirements = input.brief.requirements;
  const requirementCoverages = requirements.map((item) => coverage(item, content));
  const uncoveredRequirements = requirements.filter((item, index) => requirementCoverages[index] < 0.6);
  const requirementsPassed = uncoveredRequirements.length === 0;
  addCheck("brief requirement coverage", requirementsPassed, true, requirementsPassed ? "All explicit requirements meet the coverage threshold." : `Uncovered requirements: ${uncoveredRequirements.join(" | ")}`);
  if (!requirementsPassed) {
    blockers.push({ severity: "critical", category: "requirements", message: `The deliverable does not adequately cover: ${uncoveredRequirements.join(" | ")}` });
    revisionInstructions.push(`Address every missing requirement explicitly: ${uncoveredRequirements.join("; ")}`);
  }

  const criteria = input.brief.successCriteria;
  const criterionCoverages = criteria.map((item) => coverage(item, content));
  const unmetCriteria = criteria.filter((item, index) => criterionCoverages[index] < 0.6);
  const criteriaPassed = unmetCriteria.length === 0;
  addCheck("success criteria coverage", criteriaPassed, true, criteriaPassed ? "All explicit success criteria meet the coverage threshold." : `Unmet criteria: ${unmetCriteria.join(" | ")}`);
  if (!criteriaPassed) {
    blockers.push({ severity: "critical", category: "success-criteria", message: `The deliverable does not adequately demonstrate: ${unmetCriteria.join(" | ")}` });
    revisionInstructions.push(`Make the success criteria demonstrably true in the deliverable: ${unmetCriteria.join("; ")}`);
  }

  const evidence = Array.isArray(input.research.evidence) ? input.research.evidence : [];
  const evidencePassed = evidence.length > 0 && evidenceCoverage(evidence, content) >= Math.max(0.5, 1 / evidence.length);
  addCheck("evidence traceability", evidencePassed, true, evidencePassed ? "Material research themes have observable representation in the deliverable." : "The deliverable cannot demonstrate sufficient connection to the supplied evidence.");
  if (!evidencePassed) {
    blockers.push({ severity: "critical", category: "evidence", message: "The deliverable is not sufficiently traceable to the verified research evidence." });
    revisionInstructions.push("Ground the important conclusions in the supplied evidence and make the evidence-supported reasoning visible without inventing facts.");
  }

  const analysisPassed = input.analysis.evidenceCount > 0 && input.analysis.findings.length > 0;
  addCheck("analysis integrity", analysisPassed, true, analysisPassed ? "The deliverable has a non-empty evidence-backed analysis package." : "Analysis package is empty or invalid.");
  if (!analysisPassed) {
    blockers.push({ severity: "critical", category: "analysis", message: "No valid evidence-backed analysis is available for the deliverable." });
    revisionInstructions.push("Use only the supplied verified analysis and do not introduce unsupported conclusions.");
  }

  const placeholders = /\b(?:TODO|TBD|PLACEHOLDER|INSERT\s+(?:NAME|TEXT|LINK)|\[your\s+[^\]]+\])\b/i.test(content);
  addCheck("placeholder-free", !placeholders, true, placeholders ? "Unresolved placeholder text is present." : "No obvious unresolved placeholders detected.");
  if (placeholders) {
    blockers.push({ severity: "critical", category: "finish", message: "The deliverable contains unresolved placeholder text." });
    revisionInstructions.push("Remove every unresolved placeholder and replace it with verified project-specific content or omit the section.");
  }

  const fillerMatches = FILLER_PATTERNS.filter((pattern) => pattern.test(content));
  const fillerPassed = fillerMatches.length === 0;
  addCheck("natural professional writing", fillerPassed, true, fillerPassed ? "No obvious canned AI filler patterns detected." : `Canned/filler patterns detected: ${fillerMatches.length}`);
  if (!fillerPassed) {
    blockers.push({ severity: "high", category: "writing-quality", message: "The deliverable contains obvious canned or generic AI-style filler." });
    revisionInstructions.push("Rewrite generic or canned passages so the work is specific, direct, natural, and useful to this client.");
  }

  const headings = content.match(/^#{1,6}\s+.+$/gm) ?? [];
  const repeatedHeading = headings.length > 0 && new Set(headings.map((heading) => heading.trim().toLowerCase())).size < headings.length;
  addCheck("internal consistency", !repeatedHeading, false, repeatedHeading ? "Repeated headings may indicate duplicated or poorly structured content." : "No duplicated headings detected.");
  if (repeatedHeading) warnings.push({ severity: "medium", category: "structure", message: "Repeated headings were detected." });

  const audience = input.brief.audience?.trim();
  const audiencePassed = !audience || coverage(audience, content) >= 0.2;
  addCheck("audience relevance", audiencePassed, false, audiencePassed ? "Audience context has some observable representation." : "Audience context is not clearly represented by the deterministic relevance heuristic.");
  if (!audiencePassed) {
    warnings.push({ severity: "medium", category: "audience", message: `Audience relevance is weak for: ${audience}` });
    revisionInstructions.push(`Make the work clearly useful for the intended audience: ${audience}.`);
  }

  const tone = input.brief.tone?.trim();
  const tonePassed = !tone || coverage(tone, content) >= 0.2;
  addCheck("tone alignment", tonePassed, false, tonePassed ? "Tone has some observable representation." : "Tone alignment could not be established strongly by the deterministic heuristic.");
  if (!tonePassed) {
    warnings.push({ severity: "medium", category: "tone", message: `Tone alignment is weak for: ${tone}` });
    revisionInstructions.push(`Revise the voice to fit the requested tone: ${tone}.`);
  }

  const score = Math.max(0, Math.min(100,
    100
      - blockers.filter((issue) => issue.severity === "critical").length * 18
      - blockers.filter((issue) => issue.severity === "high").length * 12
      - warnings.length * 3,
  ));

  return {
    passed: blockers.length === 0 && score >= 80,
    score,
    blockers,
    warnings,
    checks,
    revisionInstructions: [...new Set(revisionInstructions)],
    evaluatedAt: new Date().toISOString(),
    revisionAttempt: input.revisionAttempt ?? 0,
  };
}
