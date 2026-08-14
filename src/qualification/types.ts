import type { Prospect } from "../prospects/types";

export interface QualificationCriteria {
  hasWebsite: boolean;
  hasIdentifiableBusiness: boolean;
  hasPotentialNeed: boolean;
  hasEvidence: boolean;
  commercialFit: boolean;
  likelyUsdMarket: boolean;
}

export type QualificationAction =
  | "research"
  | "outreach"
  | "monitor"
  | "reject";

export interface QualificationDecision {
  action: QualificationAction;
  confidence: number;
  rationale: string;
}

export interface QualificationResult {
  prospectId: string;
  score: number;
  qualified: boolean;
  criteria: QualificationCriteria;
  reasons: string[];
  risks: string[];
  recommendedAction: string;
  decision: QualificationDecision;
}
