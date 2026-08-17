export interface EvidenceItem {
  source?: string;
  observation?: string;
  relevance?: string;
}

export interface AnalysisPackage {
  summary: string;
  findings: string[];
  evidenceReferences: number[];
  evidenceCount: number;
}

export function synthesizeEvidence(evidence: EvidenceItem[]): AnalysisPackage {
  const usable = evidence.filter((item) =>
    typeof item.observation === "string" && item.observation.trim().length > 0,
  );

  if (usable.length === 0) {
    throw new Error("Analysis requires at least one evidence observation");
  }

  const findings = usable.map((item, index) => {
    const observation = item.observation!.trim().replace(/\s+/g, " ");
    const relevance = typeof item.relevance === "string" && item.relevance.trim()
      ? ` Relevance: ${item.relevance.trim()}`
      : "";
    return `[Evidence ${index + 1}] ${observation}${relevance}`;
  });

  return {
    summary: `Synthesized ${usable.length} verified evidence item(s). Findings are evidence-backed and should not be treated as claims beyond the supplied sources.`,
    findings,
    evidenceReferences: findings.map((_, index) => index + 1),
    evidenceCount: usable.length,
  };
}
