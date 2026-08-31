import type { AtlasProjectBrief } from "./brief";
import type { AnalysisPackage, EvidenceItem } from "./analysis";

export interface TraceabilityItem {
  kind: "requirement" | "success-criterion";
  item: string;
  outputCoverage: number;
  supportingEvidence: number[];
  verified: boolean;
}

export interface CustomerReviewIssue {
  severity: "critical" | "high" | "medium";
  category: string;
  message: string;
}

export interface CustomerReviewReport {
  passed: boolean;
  blockers: CustomerReviewIssue[];
  warnings: CustomerReviewIssue[];
  traceability: TraceabilityItem[];
  revisionInstructions: string[];
  reviewedAt: string;
  revisionAttempt: number;
}

export interface CustomerReviewInput {
  brief: AtlasProjectBrief;
  content: string;
  evidence: EvidenceItem[];
  analysis: AnalysisPackage;
  revisionAttempt?: number;
}

const STOP_WORDS = new Set(["about", "after", "also", "been", "being", "from", "have", "into", "more", "that", "their", "there", "these", "they", "this", "through", "with", "would", "your"]);
const REJECTION_PATTERNS = [
  /as an ai language model/i,
  /i cannot (?:complete|provide|answer)/i,
  /hope this helps/i,
  /feel free to reach out/i,
  /in conclusion,?\s*$/im,
];
const INTERNAL_PROCESS_PATTERNS = [
  /\b(?:ATLAS|internal workflow|internal instructions|internal review|quality gate|adversarial review|independent quality review|revision attempt|revision focus|previous draft was rejected|bounded revision|deterministic fallback|zero-cost deterministic fallback|fallback mode|verification note)\b/i,
];
const HIGH_RISK_CLAIM_PATTERNS = [
  /\b\d+(?:\.\d+)?\s*%/i,
  /(?:\$|₹|€|£)\s?\d/i,
  /\b(?:revenue|customers?|users?|market size|growth rate|conversion rate|market share)\b/i,
  /\b(?:guarantee|guaranteed|proves?|proven|best|largest|leading|always|never)\b/i,
];
const ACTION_WORDS = /\b(?:recommend|recommendation|should|next step|prioritize|implement|consider|evaluate|test|decide|avoid|use|target|measure)\b/i;
const CONFLICT_QUALIFIERS = /\b(?:conflict|conflicting|disagree|disagreement|different sources|sources differ|differs|range|ranged|between|varies|variation|reported (?:at|as)|respectively)\b/i;

function tokens(value: string): string[] {
  return value.toLowerCase()
    .replace(/https?:\/\/[^\s)]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !STOP_WORDS.has(token));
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

function evidenceSupports(text: string, evidence: EvidenceItem[]): number[] {
  return evidence.flatMap((item, index) => {
    const observation = typeof item.observation === "string" ? item.observation : "";
    const source = typeof item.source === "string" ? sourceHost(item.source) : "";
    const supported = Boolean(observation.trim()) && coverage(observation, text) >= 0.35;
    const sourceMentioned = Boolean(source && text.toLowerCase().includes(source));
    return supported || sourceMentioned ? [index + 1] : [];
  });
}

function claimNumbers(text: string): string[] {
  const withoutEvidenceLabels = text.replace(/^\s*(?:\[\s*Evidence\s+\d+\s*\]|\d+[.)])\s*/i, "");
  return withoutEvidenceLabels.match(/\d+(?:\.\d+)?/g) ?? [];
}

function highRiskClaimSupported(text: string, evidence: EvidenceItem[]): boolean {
  const numbers = claimNumbers(text);
  const hasCurrency = /(?:\$|₹|€|£)\s?\d/i.test(text);
  const numericClaim = /\b\d+(?:\.\d+)?\s*%/i.test(text) || hasCurrency;
  if (numericClaim && CONFLICT_QUALIFIERS.test(text) && numbers.length > 1) {
    const evidenceNumbers = evidence.flatMap((item) => numericValues(typeof item.observation === "string" ? item.observation : ""));
    const distinctNumericSets = new Set(evidence.map((item) => numericValues(typeof item.observation === "string" ? item.observation : "").join(",")));
    if (numbers.every((number) => evidenceNumbers.includes(number)) && distinctNumericSets.size >= 2) return true;
  }
  return evidence.some((item) => {
    const observation = typeof item.observation === "string" ? item.observation : "";
    const source = typeof item.source === "string" ? sourceHost(item.source) : "";
    if (!observation.trim()) return false;
    if (numericClaim) {
      if (numbers.length === 0) return false;
      const observationNumbers: string[] = observation.match(/\d+(?:\.\d+)?/g) ?? [];
      if (!numbers.every((number) => observationNumbers.includes(number))) return false;
    }
    if (source && text.toLowerCase().includes(source)) return true;
    return coverage(observation, text) >= 0.55;
  });
}

function numericValues(text: string): string[] {
  return [...new Set(text.match(/\d+(?:\.\d+)?/g) ?? [])];
}

function conflictingEvidenceForClaim(text: string, evidence: EvidenceItem[]): boolean {
  const claimNumericValues = claimNumbers(text);
  if (claimNumericValues.length === 0 || CONFLICT_QUALIFIERS.test(text)) return false;

  const relevant = evidence.filter((item) => {
    const observation = typeof item.observation === "string" ? item.observation : "";
    if (!observation.trim()) return false;
    const observationNumbers = numericValues(observation);
    if (observationNumbers.length === 0) return false;
    return coverage(observation, text) >= 0.35 || observationNumbers.some((value) => claimNumericValues.includes(value));
  });

  if (relevant.length < 2) return false;
  const distinctNumericSets = new Set(relevant.map((item) => numericValues(item.observation ?? "").join(",")));
  if (distinctNumericSets.size < 2) return false;

  const claimIsSupportedByOne = relevant.some((item) => {
    const observationNumbers = numericValues(item.observation ?? "");
    return claimNumericValues.every((number) => observationNumbers.includes(number));
  });
  return claimIsSupportedByOne;
}

function sentences(content: string): string[] {
  return content.split(/(?<=[.!?])\s+|\n+/).map((item) => item.trim()).filter(Boolean);
}

function isPresentedEvidence(text: string): boolean {
  return /(?:\*\*Verified observation:\*\*|(?:^|\n)\s*(?:\[\s*Evidence\s+\d+\s*\]|\d+[.)]))/i.test(text) || /\b(?:verified observation|source-grounded evidence)\b/i.test(text);
}

export function reviewAsCustomer(input: CustomerReviewInput): CustomerReviewReport {
  const content = input.content.trim();
  const blockers: CustomerReviewIssue[] = [];
  const warnings: CustomerReviewIssue[] = [];
  const revisionInstructions: string[] = [];
  const traceability: TraceabilityItem[] = [];

  const addBlocker = (severity: CustomerReviewIssue["severity"], category: string, message: string, instruction: string): void => {
    blockers.push({ severity, category, message });
    revisionInstructions.push(instruction);
  };

  for (const requirement of input.brief.requirements) {
    const outputCoverage = coverage(requirement, content);
    const supportingEvidence = evidenceSupports(requirement, input.evidence);
    const verified = outputCoverage >= 0.6;
    traceability.push({ kind: "requirement", item: requirement, outputCoverage, supportingEvidence, verified });
    if (!verified) addBlocker("critical", "missing-requirement", `Customer could reject the deliverable because this requirement is not clearly addressed: ${requirement}`, `Explicitly satisfy the client requirement: ${requirement}`);
  }

  for (const criterion of input.brief.successCriteria) {
    const outputCoverage = coverage(criterion, content);
    const supportingEvidence = evidenceSupports(criterion, input.evidence);
    const verified = outputCoverage >= 0.6;
    traceability.push({ kind: "success-criterion", item: criterion, outputCoverage, supportingEvidence, verified });
    if (!verified) addBlocker("critical", "missing-success-criterion", `Customer could reject the deliverable because this success criterion is not demonstrably satisfied: ${criterion}`, `Make the success criterion demonstrably true: ${criterion}`);
  }

  if (input.evidence.length === 0 || input.analysis.evidenceCount < 1 || input.analysis.evidenceReferences.length < 1) {
    addBlocker("critical", "evidence-boundary", "A paying customer could not trust the deliverable because the review cannot establish a verified evidence boundary.", "Use only conclusions that can be traced to the supplied verified evidence.");
  }

  const internalProcessLeak = INTERNAL_PROCESS_PATTERNS.find((pattern) => pattern.test(content));
  if (internalProcessLeak) {
    addBlocker("high", "internal-process-leak", "The customer-facing deliverable exposes internal ATLAS execution, review, verification, or generation-process language.", "Remove all internal workflow, review, verification, fallback, or revision-process language from the customer-facing deliverable; retain only useful project content, evidence, analysis, and recommendations.");
  }

  const riskySentences = sentences(content)
    .filter((sentence) => !isPresentedEvidence(sentence))
    .filter((sentence) => HIGH_RISK_CLAIM_PATTERNS.some((pattern) => pattern.test(sentence)));
  const unsupportedRisky = riskySentences.filter((sentence) => !highRiskClaimSupported(sentence, input.evidence));
  if (unsupportedRisky.length > 0) {
    addBlocker("critical", "unsupported-claim", `The deliverable contains ${unsupportedRisky.length} high-risk material claim(s) that the supplied evidence does not support.`, "Remove, qualify, or explicitly source every material factual claim that cannot be supported by verified evidence.");
  }

  const conflictingRisky = riskySentences.filter((sentence) => conflictingEvidenceForClaim(sentence, input.evidence));
  if (conflictingRisky.length > 0) {
    addBlocker("critical", "conflicting-evidence", `The deliverable contains ${conflictingRisky.length} material claim(s) where supplied evidence contains conflicting numeric observations that are not explicitly reconciled.`, "Reconcile conflicting evidence before delivery: qualify the claim, present the disagreement or range, or obtain stronger verified evidence.");
  }

  const rejectionPattern = REJECTION_PATTERNS.find((pattern) => pattern.test(content));
  if (rejectionPattern) {
    addBlocker("high", "customer-rejection", "The writing contains language likely to make a paying customer perceive the deliverable as generic, unfinished, or AI-generated.", "Rewrite the flagged passage into direct, project-specific professional language.");
  }

  const decisionDeliverable = /\b(?:report|analysis|strategy|recommendation|plan|assessment|brief)\b/i.test(input.brief.deliverableType);
  if (decisionDeliverable && !ACTION_WORDS.test(content)) {
    warnings.push({ severity: "medium", category: "usefulness", message: "The deliverable contains little visible decision or action language; a paying customer may find it descriptive rather than useful." });
    revisionInstructions.push("Add concrete, evidence-grounded implications, recommendations, or next steps appropriate to the brief without inventing facts.");
  }

  const sourceMentions = input.evidence.filter((item) => {
    const source = typeof item.source === "string" ? sourceHost(item.source) : "";
    return Boolean(source && content.toLowerCase().includes(source));
  }).length;
  if (input.evidence.length > 0 && sourceMentions === 0) {
    warnings.push({ severity: "medium", category: "provenance-visibility", message: "No supplied source host is visibly referenced in the deliverable; customer confidence in provenance may be weak." });
    revisionInstructions.push("Make source provenance visible where appropriate to the requested deliverable without adding unsupported citations.");
  }

  return {
    passed: blockers.length === 0,
    blockers,
    warnings,
    traceability,
    revisionInstructions: [...new Set(revisionInstructions)],
    reviewedAt: new Date().toISOString(),
    revisionAttempt: input.revisionAttempt ?? 0,
  };
}