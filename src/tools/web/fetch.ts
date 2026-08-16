export interface WebPage {
  url: string;
  title: string;
  text: string;
}

export async function fetchWebPage(url: string, signal?: AbortSignal): Promise<WebPage> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "ATLAS-Research/0.1",
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${url}: ${response.status} ${response.statusText}`,
    );
  }

  const html = await response.text();

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const title = titleMatch?.[1]?.trim() ?? "";

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    url,
    title,
    text,
  };
}
