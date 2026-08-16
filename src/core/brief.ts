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

export interface BriefValidationResult {
  valid: boolean;
  brief?: AtlasProjectBrief;
  errors: string[];
}

export function validateProjectBrief(input: unknown): BriefValidationResult {
  if (!input || typeof input !== "object") {
    return { valid: false, errors: ["Project brief must be an object."] };
  }

  const value = input as Record<string, unknown>;
  const errors: string[] = [];

  const requiredStrings = ["projectName", "objective", "deliverableType"] as const;
  for (const key of requiredStrings) {
    if (typeof value[key] !== "string" || !value[key].trim()) {
      errors.push(`${key} is required.`);
    }
  }

  const arrayFields = ["requirements", "constraints", "successCriteria", "referenceUrls"] as const;
  for (const key of arrayFields) {
    if (!Array.isArray(value[key])) {
      errors.push(`${key} must be an array.`);
    }
  }

  if (Array.isArray(value.successCriteria) && value.successCriteria.length === 0) {
    errors.push("successCriteria must contain at least one criterion.");
  }

  if (Array.isArray(value.referenceUrls)) {
    for (const url of value.referenceUrls) {
      if (typeof url !== "string" || !/^https?:\/\//i.test(url.trim())) {
        errors.push("referenceUrls must contain only http(s) URLs.");
        break;
      }
    }
  }

  if (errors.length > 0) return { valid: false, errors };

  const normalizeList = (items: unknown[]): string[] =>
    items.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);

  const brief: AtlasProjectBrief = {
    projectName: String(value.projectName).trim(),
    objective: String(value.objective).trim(),
    requirements: normalizeList(value.requirements as unknown[]),
    constraints: normalizeList(value.constraints as unknown[]),
    audience: typeof value.audience === "string" && value.audience.trim() ? value.audience.trim() : undefined,
    tone: typeof value.tone === "string" && value.tone.trim() ? value.tone.trim() : undefined,
    deliverableType: String(value.deliverableType).trim(),
    successCriteria: normalizeList(value.successCriteria as unknown[]),
    referenceUrls: normalizeList(value.referenceUrls as unknown[]),
  };

  return { valid: true, brief, errors: [] };
}
