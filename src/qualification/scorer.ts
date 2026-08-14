import type { Prospect } from "../prospects/types";
import type {
  QualificationCriteria,
  QualificationResult,
} from "./types";

export function qualifyProspect(
  prospect: Prospect,
): QualificationResult {
  const criteria: QualificationCriteria = {
    hasWebsite: Boolean(prospect.website),
    hasIdentifiableBusiness:
      Boolean(prospect.companyName) &&
      prospect.companyName !== "Unknown business" &&
      prospect.companyName !== "Discovery pending",
    hasPotentialNeed: Boolean(
      prospect.observedProblem ||
      prospect.potentialNeed ||
      prospect.recommendedService,
    ),
    hasEvidence: prospect.evidence.length > 0,
    commercialFit: Boolean(
      prospect.industry ||
      prospect.description,
    ),
    likelyUsdMarket: Boolean(
      prospect.country &&
      ["US", "USA", "United States", "Canada", "UK", "United Kingdom"].includes(
        prospect.country,
      ),
    ),
  };

  let score = 0;
  const reasons: string[] = [];
  const risks: string[] = [];

  if (criteria.hasWebsite) {
    score += 15;
    reasons.push("Business has a public website.");
  } else {
    risks.push("No public website identified.");
  }

  if (criteria.hasIdentifiableBusiness) {
    score += 20;
    reasons.push("Business identity appears identifiable.");
  } else {
    risks.push("Business identity is unclear.");
  }

  if (criteria.hasPotentialNeed) {
    score += 25;
    reasons.push("A potential commercial need was identified.");
  } else {
    risks.push("No specific commercial need has been established.");
  }

  if (criteria.hasEvidence) {
    score += 15;
    reasons.push("Evidence from a public source is available.");
  } else {
    risks.push("Insufficient evidence.");
  }

  if (criteria.commercialFit) {
    score += 15;
    reasons.push("Business appears commercially relevant.");
  } else {
    risks.push("Commercial relevance is unclear.");
  }

  if (criteria.likelyUsdMarket) {
    score += 10;
    reasons.push("Business appears to operate in a target USD market.");
  }

  const qualified =
    score >= 70 &&
    criteria.hasPotentialNeed &&
    criteria.hasEvidence;

  return {
    prospectId: prospect.id,
    score,
    qualified,
    criteria,
    reasons,
    risks,
    recommendedAction: qualified
      ? "Research further and prepare personalized outreach."
      : "Do not prioritize until stronger evidence is available.",
  };
}
