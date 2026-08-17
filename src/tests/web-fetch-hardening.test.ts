import assert from "node:assert/strict";
import { fetchWebPage } from "../tools/web/fetch";

async function run(): Promise<void> {
  await assert.rejects(
    () => fetchWebPage("file:///etc/passwd"),
    /unsupported protocol/,
    "non-http protocols must be blocked before network access",
  );

  await assert.rejects(
    () => fetchWebPage("http://127.0.0.1:8080/"),
    /private or loopback address/,
    "direct loopback targets must be blocked before network access",
  );

  await assert.rejects(
    () => fetchWebPage("http://localhost:3000/"),
    /local\/internal hostname/,
    "local hostnames must be blocked before network access",
  );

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
    "oversized responses must be rejected",
  );

  const validFetch: typeof fetch = async () => new Response(
    "<html><title>Safe source</title><body>Verified public content.</body></html>",
    { status: 200, headers: { "content-type": "text/html" } },
  );
  const page = await fetchWebPage("https://93.184.216.34/", undefined, validFetch);
  assert.equal(page.title, "Safe source");
  assert.match(page.text, /Verified public content/);

  console.log("Web fetch hardening tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
