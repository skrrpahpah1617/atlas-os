import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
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

  const observedRequests: Array<{ hostname?: string; hostHeader?: string; servername?: string }> = [];
  const lookupImpl = (async (
    hostname: string,
    options: { all: true; order: "verbatim" },
  ): Promise<Array<{ address: string; family: number }>> => {
    assert.equal(hostname, "rebind.test");
    assert.equal(options.all, true);
    return [{ address: "93.184.216.34", family: 4 }];
  }) as typeof import("node:dns/promises").lookup;
  const requestImpl = (options: { hostname?: string; headers?: Record<string, string>; servername?: string }, callback: (response: EventEmitter & { statusCode: number; statusMessage: string; headers: Record<string, string> }) => void) => {
    observedRequests.push({
      hostname: options.hostname,
      hostHeader: options.headers?.Host,
      servername: options.servername,
    });
    const request = new EventEmitter() as EventEmitter & { destroy: () => void; end: () => void };
    request.destroy = () => undefined;
    request.end = () => {
      const response = new EventEmitter() as EventEmitter & {
        statusCode: number;
        statusMessage: string;
        headers: Record<string, string>;
      };
      response.statusCode = 200;
      response.statusMessage = "OK";
      response.headers = { "content-type": "text/html" };
      queueMicrotask(() => {
        callback(response);
        response.emit("data", "<html><title>Pinned</title><body>safe</body></html>");
        response.emit("end");
      });
    };
    return request as never;
  };

  const pinnedPage = await fetchWebPage(
    "https://rebind.test/research?q=1",
    undefined,
    undefined,
    lookupImpl,
    requestImpl as never,
  );
  assert.equal(pinnedPage.title, "Pinned");
  assert.deepEqual(observedRequests, [{
    hostname: "93.184.216.34",
    hostHeader: "rebind.test",
    servername: "rebind.test",
  }], "the approved DNS address must be the connection target while Host/SNI preserve the original hostname");

  const redirectPinnedRequests: string[] = [];
  const redirectRequestImpl = (options: { hostname?: string }, callback: (response: EventEmitter & { statusCode: number; statusMessage: string; headers: Record<string, string> }) => void) => {
    redirectPinnedRequests.push(options.hostname ?? "");
    const request = new EventEmitter() as EventEmitter & { destroy: () => void; end: () => void };
    request.destroy = () => undefined;
    request.end = () => {
      const response = new EventEmitter() as EventEmitter & {
        statusCode: number;
        statusMessage: string;
        headers: Record<string, string>;
      };
      response.statusCode = 302;
      response.statusMessage = "Found";
      response.headers = { location: "http://127.0.0.1:8080/private" };
      queueMicrotask(() => {
        callback(response);
        response.emit("end");
      });
    };
    return request as never;
  };

  await assert.rejects(
    () => fetchWebPage("http://rebind.test/", undefined, undefined, lookupImpl, redirectRequestImpl as never),
    /private or loopback address/,
    "a redirect must be revalidated before a second connection is attempted",
  );
  assert.deepEqual(redirectPinnedRequests, ["93.184.216.34"]);

  console.log("Web fetch hardening tests passed.");
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
