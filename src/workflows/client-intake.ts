import { getProspect } from "../prospects/store";
import { runBriefOutcomeWorkflow, type BriefOutcomeResult } from "./brief-outcome";
import type { AtlasCore } from "../core/atlas";
import { validateProjectBrief, type AtlasProjectBrief } from "../core/brief";

export interface ClientIntakeResult extends BriefOutcomeResult {
  prospectId: string;
  clientCompany: string;
}

export async function runQualifiedClientIntake(
  prospectId: string,
  input: unknown,
  atlas: AtlasCore,
): Promise<ClientIntakeResult> {
  const normalizedProspectId = prospectId.trim();
  if (!normalizedProspectId) throw new Error("Client intake requires a prospectId");

  const prospect = getProspect(normalizedProspectId);
  if (!prospect) throw new Error(`Qualified client intake prospect not found: ${normalizedProspectId}`);

  if (prospect.status !== "qualified") {
    throw new Error(`Prospect is not qualified for client intake: ${normalizedProspectId}`);
  }

  const validation = validateProjectBrief(input);
  if (!validation.valid || !validation.brief) {
    throw new Error(`Invalid client project brief: ${validation.errors.join("; ")}`);
  }

  const brief: AtlasProjectBrief = validation.brief;
  const result = await runBriefOutcomeWorkflow(
    {
      ...brief,
      constraints: [
        ...brief.constraints,
        `Qualified client prospect: ${prospect.companyName}`,
      ],
    },
    atlas,
    {
      prospectId: normalizedProspectId,
      clientCompany: prospect.companyName,
    },
  );

  return {
    ...result,
    prospectId: normalizedProspectId,
    clientCompany: prospect.companyName,
  };
}
