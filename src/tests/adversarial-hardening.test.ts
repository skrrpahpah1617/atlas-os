import assert from "node:assert/strict";
import { verifyTaskResult } from "../core/verifier";
import { planFollowUp } from "../core/decision-engine";
import { fetchWebPage } from "../tools/web/fetch";
import type { AtlasTask } from "../core/types";

function deliveryTask(path: string, filename: string, content: string): AtlasTask {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "Adversarial delivery verification",
    kind: "delivery",
    priority: "high",
    status: "completed",
    createdAt: now,
    updatedAt: now,
    result: {
      agent: "operator",
      status: "completed",
      summary: "Delivery artifact created.",
      artifact: { path, filename, content },
    },
  };
}

async function run(): Promise<void> {
  const content = "A substantial client-ready deliverable containing enough verified material to exercise the delivery verification path safely.";
  assert.equal(
    planFollowUp({ qualification: { prospectId: "p1", score: 40, qualified: false, criteria: { hasNeed: false, hasEvidence: true } } }),
    null,
    "monitor decisions must not create an unbounded qualification chain",
  );

  const outside = deliveryTask("/tmp/atlas-outside.md", "atlas-outside.md", content);
  assert.equal(verifyTaskResult(outside).ok, false, "delivery verification must reject artifacts outside the managed directory");

  const redirectFetch: typeof fetch = async () => new Response(null, {
    status: 302,
    headers: { location: "http://127.0.0.1:8080/private" },
  });
  await assert.rejects(
    () => fetchWebPage("https://93.184.216.34/", undefined, redirectFetch),
    /private or loopback address/,
    "redirects into private address space must be blocked",
  );

  const oversized = "x".repeat(2 * 1024 * 1024 + 1);
  const oversizedFetch: typeof fetch = async () => new Response(oversized, { status: 200 });
  await assert.rejects(
    () => fetchWebPage("https://93.184.216.34/", undefined, oversizedFetch),
    /exceeds the 2097152-byte limit/,
    "oversized web responses must be rejected",
  );

  await assert.rejects(
    () => fetchWebPage("http://127.0.0.1:8080/"),
    /private or loopback address/,
    "direct private addresses must be blocked before network access",
  );

  console.log("Adversarial hardening tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
