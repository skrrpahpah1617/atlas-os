import type { AtlasCore } from "../core/atlas";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";
import type { DiscoveryRequest } from "../prospects/discovery";

export interface ProspectingWorkflowResult {
  missionId: string;
  discoveryTask: AtlasTask;
  qualificationTasks: AtlasTask[];
  qualifiedProspects: string[];
}

function requireVerifiedTask(task: AtlasTask): AtlasTask {
  if (task.status !== "completed") {
    throw new Error(`Prospecting task did not complete: ${task.id}`);
  }

  const verification = verifyTaskResult(task);
  if (!verification.ok) {
    throw new Error(`Prospecting task verification failed: ${verification.reason}`);
  }

  return task;
}

function getQualifiedProspectIds(task: AtlasTask): string[] {
  const qualification = task.result?.qualification;
  if (!qualification || typeof qualification !== "object") return [];

  const decision = qualification as {
    qualified?: unknown;
    decision?: { action?: unknown };
  };
  const prospectId = typeof task.result?.prospectId === "string" ? task.result.prospectId : undefined;

  if (!prospectId || decision.qualified !== true) return [];
  if (decision.decision?.action !== "outreach" && decision.decision?.action !== "research") return [];

  return [prospectId];
}

export async function runClientProspectingWorkflow(
  request: DiscoveryRequest,
  atlas: AtlasCore,
): Promise<ProspectingWorkflowResult> {
  const mission = atlas.createMission(
    `Find clients: ${request.service ?? request.industry ?? "target market"}`,
    `Discover legitimate business prospects suitable for ${request.service ?? "our services"}.`,
    {
      constraints: [
        request.country ? `Target country: ${request.country}` : "",
        request.industry ? `Target industry: ${request.industry}` : "",
        request.service ? `Relevant service: ${request.service}` : "",
      ].filter(Boolean),
      priority: "high",
    },
  );
  atlas.updateMissionStatus(mission.id, "running");

  try {
    const discoveryTask = atlas.createTask(
      "Discover client prospects",
      "Find legitimate businesses that could plausibly purchase the target service.",
      "high",
      {
        missionId: mission.id,
        kind: "prospecting",
        assignedAgent: "prospector",
        input: request as unknown as Record<string, unknown>,
        maxAttempts: 1,
      },
    );

    const workerId = `prospecting-${crypto.randomUUID()}`;
    const claimedDiscovery = atlas.claimTask(discoveryTask.id, workerId);
    if (!claimedDiscovery) throw new Error(`Discovery task could not be claimed: ${discoveryTask.id}`);
    await atlas.executeTask(claimedDiscovery, workerId);

    const completedDiscovery = atlas.getState().tasks.find((task) => task.id === discoveryTask.id);
    if (!completedDiscovery) throw new Error(`Discovery task disappeared: ${discoveryTask.id}`);
    requireVerifiedTask(completedDiscovery);

    const discoveredProspects = Array.isArray(completedDiscovery.result?.prospects)
      ? completedDiscovery.result.prospects
      : [];

    const qualificationTasks: AtlasTask[] = [];
    const qualifiedProspects: string[] = [];

    for (const prospect of discoveredProspects) {
      if (!prospect || typeof prospect !== "object") continue;
      const prospectId = "id" in prospect && typeof prospect.id === "string" ? prospect.id : undefined;
      if (!prospectId) continue;

      const task = atlas.createTask(
        `Qualify prospect ${prospectId}`,
        "Evaluate the discovered prospect for commercial fit and outreach priority.",
        "medium",
        {
          missionId: mission.id,
          kind: "qualification",
          assignedAgent: "analyst",
          input: { prospectId },
          maxAttempts: 1,
        },
      );

      const qualificationWorker = `qualification-${crypto.randomUUID()}`;
      const claimedQualification = atlas.claimTask(task.id, qualificationWorker);
      if (!claimedQualification) throw new Error(`Qualification task could not be claimed: ${task.id}`);
      await atlas.executeTask(claimedQualification, qualificationWorker);

      const completedQualification = atlas.getState().tasks.find((item) => item.id === task.id);
      if (!completedQualification) throw new Error(`Qualification task disappeared: ${task.id}`);
      requireVerifiedTask(completedQualification);
      qualificationTasks.push(completedQualification);
      qualifiedProspects.push(...getQualifiedProspectIds(completedQualification));
    }

    if (qualifiedProspects.length === 0) {
      throw new Error("Prospecting completed without a qualified prospect suitable for follow-up.");
    }

    atlas.updateMissionStatus(mission.id, "completed");

    return {
      missionId: mission.id,
      discoveryTask: completedDiscovery,
      qualificationTasks,
      qualifiedProspects: [...new Set(qualifiedProspects)],
    };
  } catch (error) {
    const currentMission = atlas.getState().missions?.find((item) => item.id === mission.id);
    if (currentMission?.status === "running") atlas.updateMissionStatus(mission.id, "failed");
    throw error;
  }
}
