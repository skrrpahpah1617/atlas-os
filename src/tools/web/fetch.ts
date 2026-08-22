import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { recordObservedResourceUsage } from "../../core/resource-context";

export interface WebPage {
  url: string;
  title: string;
  text: string;
}

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

type DnsLookup = typeof dns.lookup;
type RequestImpl = (
  options: http.RequestOptions & Partial<https.RequestOptions>,
  callback: (response: http.IncomingMessage) => void,
) => http.ClientRequest;

interface SafeRemoteTarget {
  parsed: URL;
  connectAddress: string;
}

function isPrivateIp(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized.startsWith("::ffff:")) return isPrivateIp(normalized.slice(7));
  if (net.isIPv4(normalized)) {
    const [a, b] = normalized.split(".").map(Number);
    return a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 0;
  }
  if (net.isIPv6(normalized)) {
    return normalized === "::" || normalized === "::1" || normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd");
  }
  return true;
}

async function assertSafeRemoteUrl(rawUrl: string, lookupImpl: DnsLookup = dns.lookup): Promise<SafeRemoteTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("ATLAS web fetch rejected an invalid URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`ATLAS web fetch rejected unsupported protocol: ${parsed.protocol}`);
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".internal")) {
    throw new Error("ATLAS web fetch rejected a local/internal hostname");
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error("ATLAS web fetch rejected a private or loopback address");
    return { parsed, connectAddress: hostname };
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookupImpl(hostname, { all: true, order: "verbatim" });
  } catch {
    throw new Error(`ATLAS web fetch could not resolve hostname: ${hostname}`);
  }

  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateIp(address))) {
    throw new Error("ATLAS web fetch rejected a hostname resolving to a private or loopback address");
  }

  return { parsed, connectAddress: addresses[0].address };
}

function formatHostHeader(parsed: URL): string {
  const hostname = parsed.hostname.includes(":") ? `[${parsed.hostname}]` : parsed.hostname;
  return parsed.port ? `${hostname}:${parsed.port}` : hostname;
}

function defaultRequestImpl(
  options: http.RequestOptions & Partial<https.RequestOptions>,
  callback: (response: http.IncomingMessage) => void,
): http.ClientRequest {
  return (options.protocol === "https:" ? https.request : http.request)(options, callback);
}

async function fetchPinnedRemote(
  target: SafeRemoteTarget,
  signal: AbortSignal | undefined,
  requestImpl: RequestImpl,
): Promise<Response> {
  const { parsed, connectAddress } = target;
  const requestOptions: http.RequestOptions & Partial<https.RequestOptions> = {
    protocol: parsed.protocol,
    hostname: connectAddress,
    port: parsed.port || undefined,
    path: `${parsed.pathname}${parsed.search}`,
    method: "GET",
    headers: {
      "User-Agent": "ATLAS-Research/0.1",
      Host: formatHostHeader(parsed),
    },
    ...(parsed.protocol === "https:" ? { servername: parsed.hostname } : {}),
  };

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };

    const req = requestImpl(requestOptions, (response) => {
      const chunks: Buffer[] = [];
      let total = 0;

      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.byteLength;
        if (total > MAX_RESPONSE_BYTES) {
          req.destroy();
          fail(new Error(`ATLAS web response exceeds the ${MAX_RESPONSE_BYTES}-byte limit`));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => {
        if (settled) return;
        settled = true;
        const headers: [string, string][] = [];
        for (const [key, value] of Object.entries(response.headers)) {
          if (value == null) continue;
          headers.push([key, Array.isArray(value) ? value.join(", ") : value]);
        }
        resolve(new Response(Buffer.concat(chunks, total), {
          status: response.statusCode ?? 0,
          statusText: response.statusMessage ?? "",
          headers,
        }));
      });
      response.on("error", fail);
    });

    req.on("error", fail);
    if (signal) {
      if (signal.aborted) {
        req.destroy();
        fail(new Error("ATLAS web fetch aborted"));
        return;
      }
      const onAbort = () => {
        req.destroy();
        fail(new Error("ATLAS web fetch aborted"));
      };
      signal.addEventListener("abort", onAbort, { once: true });
      req.on("close", () => signal.removeEventListener("abort", onAbort));
    }
    req.end();
  });
}

async function readResponseBody(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
    throw new Error(`ATLAS web response exceeds the ${MAX_RESPONSE_BYTES}-byte limit`);
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
      throw new Error(`ATLAS web response exceeds the ${MAX_RESPONSE_BYTES}-byte limit`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error(`ATLAS web response exceeds the ${MAX_RESPONSE_BYTES}-byte limit`);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total).toString("utf8");
}

export async function fetchWebPage(
  url: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  lookupImpl: DnsLookup = dns.lookup,
  requestImpl: RequestImpl = defaultRequestImpl,
): Promise<WebPage> {
  let currentUrl = url;
  recordObservedResourceUsage({ toolCalls: 1 });

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const safeTarget = await assertSafeRemoteUrl(currentUrl, lookupImpl);
    recordObservedResourceUsage({ externalRequests: 1 });
    const response = fetchImpl === fetch
      ? await fetchPinnedRemote(safeTarget, signal, requestImpl)
      : await fetchImpl(safeTarget.parsed, {
          headers: { "User-Agent": "ATLAS-Research/0.1" },
          redirect: "manual",
          signal,
        });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(`ATLAS web fetch received a redirect without a Location header from ${currentUrl}`);
      }
      if (redirectCount === MAX_REDIRECTS) {
        throw new Error("ATLAS web fetch exceeded the redirect limit");
      }
      currentUrl = new URL(location, safeTarget.parsed).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Failed to fetch ${currentUrl}: ${response.status} ${response.statusText}`);
    }

    const html = await readResponseBody(response);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch?.[1]?.trim() ?? "";
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return { url: safeTarget.parsed.toString(), title, text };
  }

  throw new Error("ATLAS web fetch failed unexpectedly");
}
