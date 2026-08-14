import fs from "node:fs";
import path from "node:path";
import type { AtlasState } from "../core/types";

const dataDirectory = path.join(process.cwd(), "data");
const stateFile = path.join(dataDirectory, "atlas-state.json");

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

    return structuredClone(parsed);
  } catch {
    return structuredClone(defaultState);
  }
}

export function saveState(nextState: AtlasState): void {
  ensureDataDirectory();

  fs.writeFileSync(
    stateFile,
    JSON.stringify(nextState, null, 2),
    "utf-8",
  );
}

export function clearState(): void {
  ensureDataDirectory();

  fs.writeFileSync(
    stateFile,
    JSON.stringify(defaultState, null, 2),
    "utf-8",
  );
}
