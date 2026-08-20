import assert from "node:assert/strict";
import { compactContext, attachKnowledgeIds } from "../core/context-engine";
import { clearKnowledge, listKnowledge, upsertKnowledge } from "../data/knowledge-store";

async function run(): Promise<void> {
  clearKnowledge();

  assert.throws(
    () => upsertKnowledge({
      id: "unverified",
      scope: "client",
      scopeId: "client-1",
      claim: "Unverified claim",
      evidenceRefs: [],
      sourceRefs: [],
      authoritative: true,
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-20T00:00:00.000Z",
    }),
    /requires evidence and source references/,
    "unproven claims must not become authoritative knowledge",
  );

  const record = upsertKnowledge({
    id: "verified-1",
    scope: "client",
    scopeId: "client-1",
    claim: "Client requires a written deliverable.",
    evidenceRefs: [7, 7],
    sourceRefs: ["brief-1", "brief-1"],
    authoritative: true,
    createdAt: "2026-08-20T00:00:00.000Z",
    updatedAt: "2026-08-20T00:00:00.000Z",
  });
  assert.deepEqual(record.evidenceRefs, [7], "evidence references must be deduplicated");
  assert.deepEqual(record.sourceRefs, ["brief-1"], "source references must be deduplicated");
  assert.deepEqual(listKnowledge("client", "client-1").map((item) => item.id), ["verified-1"]);
  assert.deepEqual(listKnowledge("project", "client-1"), [], "operational scopes must remain distinct");

  const context = compactContext({
    missionId: "mission-1",
    objective: "Produce a verified customer deliverable.",
    constraints: ["zero budget", "no unverified claims"],
    successCriteria: ["useful", "verified"],
    goalLineage: ["objective:1", "mission:1", "stage:research", "task:42"],
    authoritativeEvidenceRefs: [9, 2, 9],
    decisions: ["d1", "d2", "d3", "d4"],
    unresolvedQuestions: ["q1", "q2", "q3"],
    recentResults: ["r1", "r2", "r3", "r4"],
  }, { maxRecentItems: 2 });

  assert.equal(context.objective, "Produce a verified customer deliverable.");
  assert.deepEqual(context.constraints, ["zero budget", "no unverified claims"]);
  assert.deepEqual(context.goalLineage, ["objective:1", "mission:1", "stage:research", "task:42"]);
  assert.deepEqual(context.authoritativeEvidenceRefs, [2, 9], "authoritative evidence provenance must survive compaction");
  assert.deepEqual(context.decisions, ["d3", "d4"]);
  assert.deepEqual(context.unresolvedQuestions, ["q2", "q3"]);
  assert.deepEqual(context.recentResults, ["r3", "r4"]);
  assert.equal(context.compacted, true);

  const withKnowledge = attachKnowledgeIds(context, ["verified-1", "verified-1"]);
  assert.deepEqual(withKnowledge.retainedKnowledgeIds, ["verified-1"]);

  clearKnowledge();
  console.log("ATLAS context and knowledge tests passed.");
}

void run().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
