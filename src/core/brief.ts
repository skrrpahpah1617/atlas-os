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
  errors: string[];
  brief?: AtlasProjectBrief;
}

function cleanList(values: string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean);
}

export function validateProjectBrief(input: AtlasProjectBrief): BriefValidationResult {
  const errors: string[] = [];

  const projectName = input.projectName?.trim();
  const objective = input.objective?.trim();
  const deliverableType = input.deliverableType?.trim();
  const requirements = cleanList(input.requirements ?? []);
  const constraints = cleanList(input.constraints ?? []);
  const successCriteria = cleanList(input.successCriteria ?? []);
  const referenceUrls = cleanList(input.referenceUrls ?? []);

  if (!projectName) errors.push("projectName is required");
  if (!objective) errors.push("objective is required");
  if (!deliverableType) errors.push("deliverableType is required");
  if (successCriteria.length === 0) errors.push("at least one success criterion is required");

  for (const url of referenceUrls) {
    try {
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) errors.push(`reference URL must use http or https: ${url}`);
    } catch {
      errors.push(`invalid reference URL: ${url}`);
    }
  }

  if (errors.length > 0) return { valid: false, errors };

  return {
    valid: true,
    errors: [],
    brief: {
      projectName,
      objective,
      requirements,
      constraints,
      audience: input.audience?.trim() || undefined,
      tone: input.tone?.trim() || undefined,
      deliverableType,
      successCriteria,
      referenceUrls,
    },
  };
}
