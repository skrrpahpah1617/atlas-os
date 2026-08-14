export interface ProspectCandidate {
  url: string;
  source?: string;
}

export interface DiscoveryRequest {
  candidates: ProspectCandidate[];
  country?: string;
  industry?: string;
}
