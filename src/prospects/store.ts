import fs from "node:fs";
import path from "node:path";
import type { Prospect } from "./types";

const dataDirectory = path.join(process.cwd(), "data");
const prospectsFile = path.join(dataDirectory, "prospects.json");

function ensureDataDirectory(): void {
  if (!fs.existsSync(dataDirectory)) {
    fs.mkdirSync(dataDirectory, { recursive: true });
  }
}

function loadProspects(): Prospect[] {
  ensureDataDirectory();

  if (!fs.existsSync(prospectsFile)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(prospectsFile, "utf-8");
    const parsed = JSON.parse(raw) as Prospect[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveProspects(prospects: Prospect[]): void {
  ensureDataDirectory();

  fs.writeFileSync(
    prospectsFile,
    JSON.stringify(prospects, null, 2),
    "utf-8",
  );
}

function canonicalWebsite(website?: string): string | null {
  if (!website) {
    return null;
  }

  try {
    const url = new URL(website);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    return hostname || null;
  } catch {
    return null;
  }
}

function mergeProspects(existing: Prospect, incoming: Prospect): Prospect {
  const evidence = [...existing.evidence, ...incoming.evidence];
  const uniqueEvidence = evidence.filter(
    (item, index, items) =>
      items.findIndex(
        (candidate) =>
          candidate.source === item.source &&
          candidate.observation === item.observation,
      ) === index,
  );

  return {
    ...existing,
    ...incoming,
    id: existing.id,
    companyName:
      incoming.companyName !== "Unknown business"
        ? incoming.companyName
        : existing.companyName,
    description: incoming.description || existing.description,
    country: incoming.country || existing.country,
    industry: incoming.industry || existing.industry,
    observedProblem: incoming.observedProblem || existing.observedProblem,
    potentialNeed: incoming.potentialNeed || existing.potentialNeed,
    recommendedService:
      incoming.recommendedService || existing.recommendedService,
    estimatedValueUsd:
      incoming.estimatedValueUsd || existing.estimatedValueUsd,
    score: incoming.score ?? existing.score,
    evidence: uniqueEvidence,
    updatedAt: new Date().toISOString(),
  };
}

export function saveProspect(prospect: Prospect): Prospect {
  const prospects = loadProspects();

  const incomingDomain = canonicalWebsite(prospect.website);

  const existingIndex = prospects.findIndex((item) => {
    if (item.id === prospect.id) {
      return true;
    }

    const existingDomain = canonicalWebsite(item.website);
    return Boolean(incomingDomain && existingDomain === incomingDomain);
  });

  if (existingIndex >= 0) {
    prospects[existingIndex] = mergeProspects(
      prospects[existingIndex],
      prospect,
    );
  } else {
    prospects.push(structuredClone(prospect));
  }

  saveProspects(prospects);

  return structuredClone(
    existingIndex >= 0 ? prospects[existingIndex] : prospect,
  );
}

export function getProspect(id: string): Prospect | null {
  const prospects = loadProspects();
  const prospect = prospects.find((item) => item.id === id);
  return prospect ? structuredClone(prospect) : null;
}

export function listProspects(): Prospect[] {
  return structuredClone(loadProspects());
}

export function clearProspects(): void {
  saveProspects([]);
}
