import fs from "node:fs";
import path from "node:path";
import type { AtlasKnowledgeRecord } from "../core/types";

const SCHEMA_VERSION = 1;
const dataDirectory = path.join(process.cwd(), "data");
const knowledgeFile = path.join(dataDirectory, "atlas-knowledge.json");
const lockFile = `${knowledgeFile}.lock`;
const LOCK_TIMEOUT_MS = 5_000;
const STALE_LOCK_MS = 30_000;

interface KnowledgeState {
  schemaVersion: number;
  records: AtlasKnowledgeRecord[];
}

const defaultState: KnowledgeState = { schemaVersion: SCHEMA_VERSION, records: [] };

function ensureDirectory(): void {
  if (!fs.existsSync(dataDirectory)) fs.mkdirSync(dataDirectory, { recursive: true });
}

function acquireLock(): number {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      return fs.openSync(lockFile, "wx");
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") throw error;
      try {
        if (Date.now() - fs.statSync(lockFile).mtimeMs > STALE_LOCK_MS) {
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
  throw new Error(`Timed out acquiring ATLAS knowledge lock after ${LOCK_TIMEOUT_MS}ms`);
}

function releaseLock(lockHandle: number): void {
  try { fs.closeSync(lockHandle); } finally {
    try { fs.unlinkSync(lockFile); } catch { /* lock may already have been recovered */ }
  }
}

function normalize(raw: unknown): KnowledgeState {
  if (!raw || typeof raw !== "object") throw new Error("ATLAS knowledge store has an invalid schema");
  const candidate = raw as Partial<KnowledgeState>;
  if (candidate.schemaVersion !== SCHEMA_VERSION || !Array.isArray(candidate.records)) {
    throw new Error("ATLAS knowledge store has an unsupported schema");
  }
  return { schemaVersion: SCHEMA_VERSION, records: structuredClone(candidate.records) };
}

export function loadKnowledge(): AtlasKnowledgeRecord[] {
  ensureDirectory();
  if (!fs.existsSync(knowledgeFile)) return [];
  const parsed = JSON.parse(fs.readFileSync(knowledgeFile, "utf-8")) as unknown;
  return normalize(parsed).records;
}

function saveKnowledge(records: AtlasKnowledgeRecord[]): void {
  ensureDirectory();
  const lockHandle = acquireLock();
  const tempFile = path.join(dataDirectory, `atlas-knowledge.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tempFile, JSON.stringify({ schemaVersion: SCHEMA_VERSION, records }, null, 2), "utf-8");
    fs.renameSync(tempFile, knowledgeFile);
  } finally {
    try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } finally { releaseLock(lockHandle); }
  }
}

export function upsertKnowledge(record: AtlasKnowledgeRecord): AtlasKnowledgeRecord {
  const claim = record.claim.trim();
  if (!record.id.trim() || !record.scopeId.trim() || !claim) throw new Error("Knowledge ID, scope ID and claim are required");
  if (record.authoritative && (record.evidenceRefs.length === 0 || record.sourceRefs.length === 0)) {
    throw new Error("Authoritative knowledge requires evidence and source references");
  }

  const normalized: AtlasKnowledgeRecord = {
    ...structuredClone(record),
    id: record.id.trim(),
    scopeId: record.scopeId.trim(),
    claim,
    evidenceRefs: [...new Set(record.evidenceRefs)].sort((a, b) => a - b),
    sourceRefs: [...new Set(record.sourceRefs.map((value) => value.trim()).filter(Boolean))].sort(),
  };

  const records = loadKnowledge();
  const index = records.findIndex((item) => item.id === normalized.id);
  if (index >= 0) records[index] = normalized;
  else records.push(normalized);
  saveKnowledge(records);
  return structuredClone(normalized);
}

export function listKnowledge(scope: AtlasKnowledgeRecord["scope"], scopeId: string): AtlasKnowledgeRecord[] {
  return loadKnowledge()
    .filter((record) => record.scope === scope && record.scopeId === scopeId)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .map((record) => structuredClone(record));
}

export function clearKnowledge(): void {
  saveKnowledge([]);
}
