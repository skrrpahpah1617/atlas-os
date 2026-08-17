import assert from "node:assert/strict";
import { AtlasCore } from "../core/atlas";
import { clearState } from "../data/store";

async function run(): Promise<void> {
  clearState();
  const core = new AtlasCore();
  const task = core.createTask("lease fencing test");

  const firstClaim = core.claimTask(task.id, "worker-a", 1_000);
  assert.ok(firstClaim?.leaseToken, "a claim must receive a fencing token");

  await new Promise((resolve) => setTimeout(resolve, 1_100));

  const secondClaim = core.claimTask(task.id, "worker-b", 2_000);
  assert.ok(secondClaim?.leaseToken, "an expired lease should be reclaimable");
  assert.notEqual(
    firstClaim?.leaseToken,
    secondClaim?.leaseToken,
    "each lease claim must receive a fresh fencing token",
  );

  await assert.rejects(
    core.executeTask(firstClaim!, "worker-a"),
    /Task lease is not valid for execution/,
    "a stale worker must not execute after another worker reclaims the task",
  );

  assert.equal(
    core.renewTaskLease(task.id, "worker-a", firstClaim!.leaseToken!),
    false,
    "a stale worker must not renew a reclaimed lease",
  );
  assert.equal(
    core.renewTaskLease(task.id, "worker-b", secondClaim!.leaseToken!),
    true,
    "the current lease owner must be able to renew its lease",
  );

  clearState();
  console.log("Lease fencing tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
