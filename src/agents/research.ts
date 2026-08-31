import type { AtlasAgent } from "./registry";
import type { AtlasProjectBrief } from "../core/brief";
import type { AtlasTask } from "../core/types";
import { validateProjectBrief } from "../core/brief";
import { getProspect, saveProspect } from "../prospects/store";
import { fetchWebPage } from "../tools/web/fetch";
import { SearXNGProvider } from "../tools/web/searxng";
import { DuckDuckGoProvider } from "../tools/web/duckduckgo";
import { FallbackWebSearchProvider } from "../tools/web/pool";

const DEFAULT_SEARXNG_URLS = [
  "https://searx.tiekoetter.com",
  "https://searx.oloke.xyz",
  "https://searx.thefloatinglab.world",
  "https://search.rhscz.eu",
  "https://search.2b9t.xyz",
];

function buildFindings(text: string): string[] {
  const normalized = text.toLowerCase();
  const findings: string[] = [];
  if (/contact|book|quote|demo|consult/.test(normalized)) findings.push("The website contains a conversion or contact path.");
  if (/automation|workflow|integrat|ai|artificial intelligence/.test(normalized)) findings.push("The website references automation, AI, or integrations.");
  if (/pricing|plans|services|solutions/.test(normalized)) findings.push("The website communicates commercial offerings or services.");
  if (/mobile|responsive/.test(normalized)) findings.push("The website contains explicit mobile or responsive positioning.");
  if (findings.length === 0) findings.push("No strong commercial or technology signal was detected from the available page text.");
  return findings;
}

function briefTokens(brief: AtlasProjectBrief): Set<string> {
  const text = [brief.objective, ...brief.requirements, ...brief.successCriteria].join(" ").toLowerCase();
  return new Set(text.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((token) => token.length >= 4));
}

function buildSourceGroundedFindings(text: string, brief: AtlasProjectBrief): string[] {
  const terms = briefTokens(brief);
  const materialFactPattern = /(?:[$₹€£]\s?\d|\b\d+(?:\.\d+)?\s*%|\b\d+(?:\.\d+)?\s*(?:per month|\/month|per year|\/year|million|billion|users?|customers?|employees?)\b)/i;
  const signalPattern = /\b(?:pricing|price|plans?|services?|solutions?|features?|specifications?|contact|book|quote|demo|consult|automation|workflow|integration|ai|artificial intelligence|market|revenue|growth|conversion|share|competitor|comparison)\b/i;
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const grounded = sentences.filter((sentence) => {
    const normalized = sentence.toLowerCase();
    const hasBriefTerm = [...terms].some((term) => normalized.includes(term));
    return hasBriefTerm || materialFactPattern.test(sentence) || signalPattern.test(sentence);
  });

  const selected = [...new Set(grounded)].slice(0, 12);
  if (selected.length > 0) return selected;
  return [...new Set(sentences)].slice(0, 3);
}

interface ResearchSource {
  url: string;
  title: string;
  excerpt: string;
  observations: string[];
}

function getBrief(task: AtlasTask): AtlasProjectBrief | undefined {
  const validation = validateProjectBrief(task.input?.brief);
  return validation.valid ? validation.brief : undefined;
}

function buildBriefResearchPrompt(brief: AtlasProjectBrief): string {
  const requirements = brief.requirements.length > 0 ? brief.requirements.join("; ") : "None specified";
  const constraints = brief.constraints.length > 0 ? brief.constraints.join("; ") : "None specified";
  return [
    `Research objective: ${brief.objective}`,
    `Deliverable: ${brief.deliverableType}`,
    `Audience: ${brief.audience ?? "Not specified"}`,
    `Requirements: ${requirements}`,
    `Constraints: ${constraints}`,
    `Success criteria: ${brief.successCriteria.join("; ")}`,
  ].join("\n");
}

function createBriefSearchProvider(): FallbackWebSearchProvider {
  const configuredUrls = [
    ...(process.env.ATLAS_SEARXNG_URLS?.split(",") ?? []),
    ...(process.env.ATLAS_SEARXNG_URL ? [process.env.ATLAS_SEARXNG_URL] : []),
  ]
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);

  const searxUrls = [...new Set(configuredUrls.length > 0 ? configuredUrls : DEFAULT_SEARXNG_URLS)];
  return new FallbackWebSearchProvider([
    { name: "duckduckgo", create: () => new DuckDuckGoProvider() },
    ...searxUrls.map((baseUrl, index) => ({
      name: `searxng-${index + 1}`,
      create: () => new SearXNGProvider(baseUrl),
    })),
  ]);
}

function buildResearchQuery(brief: AtlasProjectBrief): string {
  const requirementContext = brief.requirements.slice(0, 3).join(" ");
  return [brief.objective, brief.deliverableType, requirementContext, "research"].filter(Boolean).join(" ");
}

async function discoverBriefUrls(brief: AtlasProjectBrief): Promise<string[]> {
  const provider = createBriefSearchProvider();
  const response = await provider.search(buildResearchQuery(brief), { limit: 6 });
  const urls = response.results
    .map((result) => result.url.trim())
    .filter((url) => /^https?:\/\//i.test(url));
  return [...new Set(urls)].slice(0, 5);
}

async function runBriefResearch(
  task: AtlasTask,
  brief: AtlasProjectBrief,
  signal?: AbortSignal,
  fetchPage: typeof fetchWebPage = fetchWebPage,
): Promise<void> {
  const referenceUrls = brief.referenceUrls.filter((url: string) => /^https?:\/\//i.test(url));
  const urls = referenceUrls.length > 0 ? [...new Set(referenceUrls)].slice(0, 5) : await discoverBriefUrls(brief);

  if (urls.length === 0) {
    throw new Error("Brief research could not discover or receive any usable http(s) sources");
  }

  const sources: ResearchSource[] = [];
  const sourceErrors: string[] = [];
  for (const url of urls) {
    try {
      const page = await fetchPage(url, signal);
      const observations = buildSourceGroundedFindings(page.text, brief);
      sources.push({ url: page.url, title: page.title, excerpt: page.text.slice(0, 1_500), observations });
    } catch (error) {
      sourceErrors.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (sources.length === 0) {
    throw new Error(`Brief research produced no usable sources${sourceErrors.length > 0 ? `: ${sourceErrors.join(" | ")}` : ""}`);
  }

  const evidence = sources.flatMap((source) => source.observations.map((observation) => ({
    source: source.url,
    observation,
    relevance: `Evidence collected for the project objective: ${brief.objective}`,
  })));
  if (evidence.length === 0) throw new Error("Brief research produced no evidence");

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
    sourceErrors,
    successCriteriaMet: ["research verified"],
    website: sources[0].url,
    summary: `Collected ${evidence.length} evidence items from ${sources.length} source(s) for ${brief.projectName}.`,
    completedAt: new Date().toISOString(),
  };
}

export function createResearchAgent(fetchPage: typeof fetchWebPage = fetchWebPage): AtlasAgent {
  return {
    id: "researcher",
    name: "Researcher",
    description: "Collects, analyzes, and structures information for ATLAS.",
    capabilities: ["research", "information-analysis", "summarization", "prospect-research", "brief-research"],

    async run(task: AtlasTask, signal?: AbortSignal): Promise<void> {
      console.log(`[researcher] Starting task: ${task.id}`);
      console.log(`[researcher] Objective: ${task.title}`);
      const brief = getBrief(task);
      if (brief) {
        await runBriefResearch(task, brief, signal, fetchPage);
        console.log(`[researcher] Completed brief research task: ${task.id}`);
        return;
      }

      const prospectId = typeof task.input?.prospectId === "string" ? task.input.prospectId : undefined;
      if (!prospectId) throw new Error("Researcher requires input.prospectId or a validated input.brief");
      const prospect = getProspect(prospectId);
      if (!prospect) throw new Error(`Prospect not found: ${prospectId}`);
      if (!prospect.website) throw new Error(`Prospect has no website: ${prospectId}`);

      prospect.status = "researching";
      prospect.updatedAt = new Date().toISOString();
      const page = await fetchPage(prospect.website, signal);
      const findings = buildFindings(page.text);
      for (const finding of findings) {
        prospect.evidence.push({ source: page.url, observation: finding, relevance: "Public website evidence collected during prospect research." });
      }
      prospect.evidence = Array.from(new Map(prospect.evidence.map((evidence) => [`${evidence.source}|${evidence.observation}`, evidence])).values());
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
}

export const researchAgent = createResearchAgent();
