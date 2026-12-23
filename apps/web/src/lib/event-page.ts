// Fetch an event page for /api/parse-event and boil it down to the text the AI
// reads: the page's schema.org Event data (most ticketing sites publish it),
// its title and description tags, then the visible text.

import { fetchPublic, readCapped } from "@/lib/public-fetch";

const MAX_BYTES = 2_000_000;
const MAX_TEXT = 30_000;

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function hasEventType(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const type = (node as Record<string, unknown>)["@type"];
  const types = Array.isArray(type) ? type : [type];
  return types.some((t) => typeof t === "string" && /Event$/.test(t));
}

/** schema.org Event objects from the page's JSON-LD blocks (inside @graph or arrays too). */
export function extractJsonLdEvents(html: string): unknown[] {
  const events: unknown[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    if (hasEventType(node)) events.push(node);
    const graph = (node as Record<string, unknown>)["@graph"];
    if (graph) visit(graph);
  };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
      // A broken block on someone else's page is not our problem; skip it.
    }
  }
  return events;
}

/** The page reduced to what the AI needs, structured data first. */
export function eventPageText(html: string): string {
  const parts: string[] = [];
  const events = extractJsonLdEvents(html);
  if (events.length) parts.push(`Structured event data:\n${JSON.stringify(events.slice(0, 3)).slice(0, 8_000)}`);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (title) parts.push(`Page title: ${decodeEntities(title).trim()}`);
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](og:title|og:description|description|og:site_name)["'][^>]*>/gi)) {
    const content = /content=["']([^"']*)["']/i.exec(m[0])?.[1];
    if (content) parts.push(`${m[1]}: ${decodeEntities(content).trim()}`);
  }
  const body = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<(nav|footer|svg|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s{2,}/g, " ")
    .trim();
  if (body) parts.push(`Page text:\n${body}`);
  return parts.join("\n\n").slice(0, MAX_TEXT);
}

/** Fetch a public event page as HTML. */
export async function fetchEventPage(raw: string): Promise<{ url: string; html: string }> {
  const { url, res } = await fetchPublic(raw, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36",
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-AU,en;q=0.9",
    },
    timeoutMs: 15_000,
  });
  if (!res.ok) throw new Error(`The page didn't load (HTTP ${res.status}).`);
  return { url: url.toString(), html: await readCapped(res, MAX_BYTES) };
}
