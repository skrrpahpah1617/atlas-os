import assert from "node:assert/strict";
import { verifyTaskResult } from "../core/verifier";
import type { AtlasTask } from "../core/types";

function qualificationTask(result: Record<string, unknown>): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "Qualify prospect",
    kind: "qualification",
    priority: "medium",
    status: "completed",
    result,
    createdAt: now,
    updatedAt: now,
  };
}

function runQualificationVerificationTests(): void {
  const valid = qualificationTask({
    status: "completed",
    summary: "Prospect qualified for personalized outreach.",
    prospectId: "prospect-1",
    evidenceCount: 2,
    qualification: {
      score: 90,
      qualified: true,
      criteria: { hasEvidence: true },
      decision: { action: "outreach" },
    },
  });

  assert.equal(verifyTaskResult(valid).ok, true);

  const missingDecision = qualificationTask({
    status: "completed",
    summary: "Prospect evaluated.",
    prospectId: "prospect-1",
    evidenceCount: 2,
    qualification: {
      score: 90,
      qualified: true,
      criteria: { hasEvidence: true },
    },
  });

  assert.equal(
    verifyTaskResult(missingDecision).ok,
    false,
    "a qualification task without a next-action decision must not be accepted",
  );

  const invalidScore = qualificationTask({
    status: "completed",
    summary: "Prospect evaluated.",
    prospectId: "prospect-1",
    evidenceCount: 2,
    qualification: {
      score: 140,
      qualified: true,
      criteria: { hasEvidence: true },
      decision: { action: "outreach" },
    },
  });

  assert.equal(
    verifyTaskResult(invalidScore).ok,
    false,
    "an out-of-range qualification score must not be accepted",
  );

  const noEvidence = qualificationTask({
    status: "completed",
    summary: "Prospect evaluated.",
    prospectId: "prospect-1",
    evidenceCount: 0,
    qualification: {
      score: 90,
      qualified: true,
      criteria: { hasEvidence: false },
      decision: { action: "outreach" },
    },
  });

  assert.equal(
    verifyTaskResult(noEvidence).ok,
    false,
    "a qualified prospect without source-backed evidence must not pass verification",
  );

  const missingEvidenceCount = qualificationTask({
    status: "completed",
    summary: "Prospect evaluated.",
    prospectId: "prospect-1",
    qualification: {
      score: 90,
      qualified: true,
      criteria: { hasEvidence: true },
      decision: { action: "outreach" },
    },
  });

  assert.equal(
    verifyTaskResult(missingEvidenceCount).ok,
    false,
    "qualification verification must require an explicit evidence count",
  );

  console.log("ATLAS qualification verification tests passed");
}

runQualificationVerificationTests();
