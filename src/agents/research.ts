import type { AtlasAgent } from "./registry";
import type { AtlasTask } from "../core/types";
import { getProspect, saveProspect } from "../prospects/store";
import { fetchWebPage } from "../tools/web/fetch";

function buildFindings(text: string): string[] {
  const normalized = text.toLowerCase();
  const findings: string[] = [];

  if (/contact|book|quote|demo|consult/.test(normalized)) {
    findings.push("The website contains a conversion or contact path.");
  }

  if (/automation|workflow|integrat|ai|artificial intelligence/.test(normalized)) {
    findings.push("The website references automation, AI, or integrations.");
  }

  if (/pricing|plans|services|solutions/.test(normalized)) {
    findings.push("The website communicates commercial offerings or services.");
  }

  if (/mobile|responsive/.test(normalized)) {
    findings.push("The website contains explicit mobile or responsive positioning.");
  }

  if (findings.length === 0) {
    findings.push("No strong commercial or technology signal was detected from the available page text.");
  }

  return findings;
}

export const researchAgent: AtlasAgent = {
  id: "researcher",
  name: "Researcher",
  description: "Collects, analyzes, and structures information for ATLAS.",
  capabilities: [
    "research",
    "information-analysis",
    "summarization",
    "prospect-research",
  ],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    console.log(`[researcher] Starting task: ${task.id}`);
    console.log(`[researcher] Objective: ${task.title}`);

    const prospectId = typeof task.input?.prospectId === "string"
      ? task.input.prospectId
      : undefined;

    if (!prospectId) {
      throw new Error("Researcher requires input.prospectId");
    }

    const prospect = getProspect(prospectId);

    if (!prospect) {
      throw new Error(`Prospect not found: ${prospectId}`);
    }

    if (!prospect.website) {
      throw new Error(`Prospect has no website: ${prospectId}`);
    }

    prospect.status = "researching";
    prospect.updatedAt = new Date().toISOString();

    const page = await fetchWebPage(prospect.website, signal);
    const findings = buildFindings(page.text);

    for (const finding of findings) {
      prospect.evidence.push({
        source: page.url,
        observation: finding,
        relevance: "Public website evidence collected during prospect research.",
      });
    }

    prospect.evidence = Array.from(
      new Map(
        prospect.evidence.map((evidence) => [
          `${evidence.source}|${evidence.observation}`,
          evidence,
        ]),
      ).values(),
    );

    if (!prospect.potentialNeed && findings.some((finding) => /commercial|conversion|automation|AI|offering/i.test(finding))) {
      prospect.potentialNeed = "Further research is warranted based on commercial or technology signals found on the public website.";
    }

    prospect.updatedAt = new Date().toISOString();
    saveProspect(prospect);

    task.result = {
      agent: "researcher",
      status: "completed",
      objective: task.title,
      prospectId,
      website: page.url,
      pageTitle: page.title,
      findings,
      evidenceAdded: findings.length,
      summary: `Research completed for ${prospect.companyName}.`,
      completedAt: new Date().toISOString(),
    };

    console.log(`[researcher] Completed task: ${task.id}`);
  },
};
