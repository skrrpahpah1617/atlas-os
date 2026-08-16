import type { AtlasAgent } from "./registry";
import type { AtlasProjectBrief } from "../core/brief";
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

interface ResearchSource {
  url: string;
  title: string;
  excerpt: string;
  observations: string[];
}

function getBrief(task: AtlasTask): AtlasProjectBrief | undefined {
  const value = task.input?.brief;
  if (!value || typeof value !== "object") return undefined;
  const brief = value as Partial<AtlasProjectBrief>;

  if (
    typeof brief.projectName !== "string" ||
    typeof brief.objective !== "string" ||
    typeof brief.deliverableType !== "string" ||
    !Array.isArray(brief.requirements) ||
    !Array.isArray(brief.constraints) ||
    !Array.isArray(brief.successCriteria) ||
    !Array.isArray(brief.referenceUrls)
  ) {
    return undefined;
  }

  return brief as AtlasProjectBrief;
}

function buildBriefResearchPrompt(brief: AtlasProjectBrief): string {
  const requirements = brief.requirements.length > 0 ? brief.requirements.join("; ") : "None specified";
  const constraints = brief.constraints.length > 0 ? brief.constraints.join("; ") : "None specified";
  const criteria = brief.successCriteria.join("; ");

  return [
    `Research objective: ${brief.objective}`,
    `Deliverable: ${brief.deliverableType}`,
    `Audience: ${brief.audience ?? "Not specified"}`,
    `Requirements: ${requirements}`,
    `Constraints: ${constraints}`,
    `Success criteria: ${criteria}`,
  ].join("\n");
}

async function runBriefResearch(task: AtlasTask, brief: AtlasProjectBrief, signal?: AbortSignal): Promise<void> {
  const urls = brief.referenceUrls.filter((url) => /^https?:\/\//i.test(url));
  if (urls.length === 0) {
    throw new Error("Researcher requires at least one verified http(s) reference URL for brief research");
  }

  const sources: ResearchSource[] = [];
  for (const url of urls) {
    const page = await fetchWebPage(url, signal);
    const observations = buildFindings(page.text);
    const excerpt = page.text.slice(0, 1_500);
    sources.push({
      url: page.url,
      title: page.title,
      excerpt,
      observations,
    });
  }

  if (sources.length === 0) {
    throw new Error("Brief research produced no usable sources");
  }

  const evidence = sources.flatMap((source) =>
    source.observations.map((observation) => ({
      source: source.url,
      observation,
      relevance: `Evidence collected for the project objective: ${brief.objective}`,
    })),
  );

  if (evidence.length === 0) {
    throw new Error("Brief research produced no evidence");
  }

  task.result = {
    agent: "researcher",
    status: "completed",
    objective: task.title,
    researchType: "project-brief",
    projectName: brief.projectName,
    researchPrompt: buildBriefResearchPrompt(brief),
    sources,
    evidence,
    evidenceAdded: evidence.length,
    website: sources[0].url,
    summary: `Collected ${evidence.length} evidence items from ${sources.length} source(s) for ${brief.projectName}.`,
    completedAt: new Date().toISOString(),
  };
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
    "brief-research",
  ],

  async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
    console.log(`[researcher] Starting task: ${task.id}`);
    console.log(`[researcher] Objective: ${task.title}`);

    const brief = getBrief(task);
    if (brief) {
      await runBriefResearch(task, brief, signal);
      console.log(`[researcher] Completed brief research task: ${task.id}`);
      return;
    }

    const prospectId = typeof task.input?.prospectId === "string"
      ? task.input.prospectId
      : undefined;

    if (!prospectId) {
      throw new Error("Researcher requires input.prospectId or a validated input.brief");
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
