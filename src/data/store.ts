import fs from "node:fs";
import path from "node:path";
import type { AtlasState } from "../core/types";

const STATE_SCHEMA_VERSION = 1;
const LOCK_TIMEOUT_MS = 5_000;
const STALE_LOCK_MS = 30_000;
const dataDirectory = path.join(process.cwd(), "data");
const stateFile = path.join(dataDirectory, "atlas-state.json");
const lockFile = `${stateFile}.lock`;

const defaultState: AtlasState = {
  status: "idle",
  schemaVersion: STATE_SCHEMA_VERSION,
  revision: 0,
  missions: [],
  tasks: [],
  events: [],
};

function ensureDataDirectory(): void {
  if (!fs.existsSync(dataDirectory)) {
    fs.mkdirSync(dataDirectory, { recursive: true });
  }
}

function normalizeState(parsed: AtlasState): AtlasState {
  return {
    ...structuredClone(parsed),
    schemaVersion: parsed.schemaVersion ?? STATE_SCHEMA_VERSION,
    revision: parsed.revision ?? 0,
    missions: parsed.missions ?? [],
  };
}

export function parseState(raw: string): AtlasState {
  let parsed: AtlasState;

  try {
    parsed = JSON.parse(raw) as AtlasState;
  } catch {
    throw new Error("ATLAS state file contains invalid JSON");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("ATLAS state file has an invalid schema");
  }

  if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== STATE_SCHEMA_VERSION) {
    throw new Error(
      `ATLAS state file has unsupported schema version: ${String(parsed.schemaVersion)}`,
    );
  }

  if (
    !["idle", "running", "error"].includes(parsed.status) ||
    !Array.isArray(parsed.tasks) ||
    !Array.isArray(parsed.events) ||
    (parsed.revision !== undefined && (!Number.isInteger(parsed.revision) || parsed.revision < 0))
  ) {
    throw new Error("ATLAS state file has an invalid schema");
  }

  return normalizeState(parsed);
}

export function loadState(): AtlasState {
  ensureDataDirectory();

  if (!fs.existsSync(stateFile)) {
    return structuredClone(defaultState);
  }

  return parseState(fs.readFileSync(stateFile, "utf-8"));
}

function acquireLock(): number {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      return fs.openSync(lockFile, "wx");
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") {
        throw error;
      }

      try {
        const age = Date.now() - fs.statSync(lockFile).mtimeMs;
        if (age > STALE_LOCK_MS) {
          fs.unlinkSync(lockFile);
          continue;
        }
      } catch {
        continue;
      }

      const waitBuffer = new SharedArrayBuffer(4);
      Atomics.wait(new Int32Array(waitBuffer), 0, 0, 10);
    }
  }

  throw new Error(`Timed out acquiring ATLAS state lock after ${LOCK_TIMEOUT_MS}ms`);
}

function releaseLock(lockHandle: number): void {
  try {
    fs.closeSync(lockHandle);
  } finally {
    try {
      fs.unlinkSync(lockFile);
    } catch {
      // Best-effort cleanup when the lock has already been recovered.
    }
  }
}

export function saveState(nextState: AtlasState): void {
  ensureDataDirectory();
  const lockHandle = acquireLock();
  const tempStateFile = path.join(
    dataDirectory,
    `atlas-state.${process.pid}.${crypto.randomUUID()}.tmp`,
  );

  try {
    const currentState = loadState();
    const expectedRevision = nextState.revision ?? 0;
    const currentRevision = currentState.revision ?? 0;

    if (expectedRevision !== currentRevision) {
      throw new Error(
        `ATLAS state revision conflict: expected ${expectedRevision}, current ${currentRevision}`,
      );
    }

    nextState.schemaVersion = STATE_SCHEMA_VERSION;
    nextState.revision = currentRevision + 1;

    fs.writeFileSync(tempStateFile, JSON.stringify(nextState, null, 2), "utf-8");
    fs.renameSync(tempStateFile, stateFile);
  } finally {
    try {
      if (fs.existsSync(tempStateFile)) {
        fs.unlinkSync(tempStateFile);
      }
    } finally {
      releaseLock(lockHandle);
    }
  }
}

export function clearState(): void {
  ensureDataDirectory();
  const lockHandle = acquireLock();
  const tempStateFile = path.join(
    dataDirectory,
    `atlas-state.${process.pid}.${crypto.randomUUID()}.tmp`,
  );

  try {
    const currentState = loadState();
    const nextState: AtlasState = {
      ...structuredClone(defaultState),
      revision: (currentState.revision ?? 0) + 1,
    };

    fs.writeFileSync(tempStateFile, JSON.stringify(nextState, null, 2), "utf-8");
    fs.renameSync(tempStateFile, stateFile);
  } finally {
    try {
      if (fs.existsSync(tempStateFile)) {
        fs.unlinkSync(tempStateFile);
      }
    } finally {
      releaseLock(lockHandle);
    }
  }
}
