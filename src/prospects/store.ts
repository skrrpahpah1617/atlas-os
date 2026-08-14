import fs from "node:fs";
import path from "node:path";
import type { Prospect } from "./types";

const dataDirectory = path.join(process.cwd(), "data");
const prospectsFile = path.join(
  dataDirectory,
  "prospects.json",
);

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

export function saveProspect(prospect: Prospect): Prospect {
  const prospects = loadProspects();

  const existingIndex = prospects.findIndex(
    (item) => item.id === prospect.id,
  );

  if (existingIndex >= 0) {
    prospects[existingIndex] = structuredClone(prospect);
  } else {
    prospects.push(structuredClone(prospect));
  }

  saveProspects(prospects);

  return structuredClone(prospect);
}

export function getProspect(id: string): Prospect | null {
  const prospects = loadProspects();

  const prospect = prospects.find(
    (item) => item.id === id,
  );

  return prospect ? structuredClone(prospect) : null;
}

export function listProspects(): Prospect[] {
  return structuredClone(loadProspects());
}

export function clearProspects(): void {
  saveProspects([]);
}
