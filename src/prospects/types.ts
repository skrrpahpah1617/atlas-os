export type ProspectStatus =
  | "new"
  | "researching"
  | "qualified"
  | "rejected"
  | "contacted"
  | "responded"
  | "converted";

export type ProspectPriority = "low" | "medium" | "high" | "critical";

export interface ProspectEvidence {
  source: string;
  observation: string;
  relevance: string;
}

export interface Prospect {
  id: string;

  companyName: string;
  website?: string;
  country?: string;
  industry?: string;

  description?: string;

  observedProblem?: string;
  potentialNeed?: string;
  recommendedService?: string;

  estimatedValueUsd?: {
    min: number;
    max: number;
  };

  score?: number;

  priority: ProspectPriority;
  status: ProspectStatus;

  evidence: ProspectEvidence[];

  discoveredAt: string;
  updatedAt: string;
}
