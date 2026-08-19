import dns from "node:dns/promises";
import net from "node:net";
import { recordObservedResourceUsage } from "../../core/resource-context";

export interface WebPage {
  url: string;
  title: string;
  text: string;
}

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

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

async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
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
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(hostname, { all: true, order: "verbatim" });
  } catch {
    throw new Error(`ATLAS web fetch could not resolve hostname: ${hostname}`);
  }

  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateIp(address))) {
    throw new Error("ATLAS web fetch rejected a hostname resolving to a private or loopback address");
  }

  return parsed;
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
): Promise<WebPage> {
  let currentUrl = url;
  recordObservedResourceUsage({ toolCalls: 1 });

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const safeUrl = await assertSafeRemoteUrl(currentUrl);
    recordObservedResourceUsage({ externalRequests: 1 });
    const response = await fetchImpl(safeUrl, {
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
      currentUrl = new URL(location, safeUrl).toString();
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

    return { url: safeUrl.toString(), title, text };
  }

  throw new Error("ATLAS web fetch failed unexpectedly");
}
