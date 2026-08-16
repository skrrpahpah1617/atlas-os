export interface AtlasProjectBrief {
  projectName: string;
  objective: string;
  requirements: string[];
  constraints: string[];
  audience?: string;
  tone?: string;
  deliverableType: string;
  successCriteria: string[];
  referenceUrls: string[];
}
