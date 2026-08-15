import fs from "node:fs";
import path from "node:path";
import type { AtlasState } from "../core/types";

const dataDirectory = path.join(process.cwd(), "data");
const stateFile = path.join(dataDirectory, "atlas-state.json");
const tempStateFile = `${stateFile}.tmp`;

const defaultState: AtlasState = {
  status: "idle",
  tasks: [],
  events: [],
};

function ensureDataDirectory(): void {
  if (!fs.existsSync(dataDirectory)) {
    fs.mkdirSync(dataDirectory, { recursive: true });
  }
}

export function loadState(): AtlasState {
  ensureDataDirectory();

  if (!fs.existsSync(stateFile)) {
    return structuredClone(defaultState);
  }

  try {
    const raw = fs.readFileSync(stateFile, "utf-8");
    const parsed = JSON.parse(raw) as AtlasState;

    if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.events)) {
      return structuredClone(defaultState);
    }

    return structuredClone(parsed);
  } catch {
    return structuredClone(defaultState);
  }
}

export function saveState(nextState: AtlasState): void {
  ensureDataDirectory();

  const serialized = JSON.stringify(nextState, null, 2);
  fs.writeFileSync(tempStateFile, serialized, "utf-8");
  fs.renameSync(tempStateFile, stateFile);
}

export function clearState(): void {
  ensureDataDirectory();

  const serialized = JSON.stringify(defaultState, null, 2);
  fs.writeFileSync(tempStateFile, serialized, "utf-8");
  fs.renameSync(tempStateFile, stateFile);
}
