import type { AtlasContextSnapshot, AtlasWorkingContext } from "./types";

const DEFAULT_RETAINED_ITEMS = 6;

function normalize(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function retainRecent(values: string[], limit: number): string[] {
  const normalized = normalize(values);
  return normalized.slice(Math.max(0, normalized.length - limit));
}

export function compactContext(
  context: AtlasWorkingContext,
  options: { maxRecentItems?: number } = {},
): AtlasContextSnapshot {
  const maxRecentItems = Math.max(1, Math.floor(options.maxRecentItems ?? DEFAULT_RETAINED_ITEMS));
  const normalized: AtlasWorkingContext = {
    missionId: context.missionId.trim(),
    objective: context.objective.trim(),
    constraints: normalize(context.constraints),
    successCriteria: normalize(context.successCriteria),
    goalLineage: normalize(context.goalLineage),
    authoritativeEvidenceRefs: [...new Set(context.authoritativeEvidenceRefs)].sort((a, b) => a - b),
    decisions: retainRecent(context.decisions, maxRecentItems),
    unresolvedQuestions: retainRecent(context.unresolvedQuestions, maxRecentItems),
    recentResults: retainRecent(context.recentResults, maxRecentItems),
  };

  if (!normalized.missionId || !normalized.objective) throw new Error("Context mission ID and objective are required");

  const compacted =
    normalized.decisions.length < normalize(context.decisions).length ||
    normalized.unresolvedQuestions.length < normalize(context.unresolvedQuestions).length ||
    normalized.recentResults.length < normalize(context.recentResults).length;

  return {
    ...normalized,
    compacted,
    retainedKnowledgeIds: [],
  };
}

export function attachKnowledgeIds(
  snapshot: AtlasContextSnapshot,
  knowledgeIds: string[],
): AtlasContextSnapshot {
  return {
    ...structuredClone(snapshot),
    retainedKnowledgeIds: [...new Set(knowledgeIds.map((id) => id.trim()).filter(Boolean))],
  };
}
