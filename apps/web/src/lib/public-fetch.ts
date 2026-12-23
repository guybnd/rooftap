// The one way the server opens a link that a person, a file or a model gave
// it: event pages, home listings, read_page, recipe pictures. Only the public
// internet may answer. Checking the name first and then fetching it is not
// enough, because the fetch looks the name up again and a hostile name can
// answer with a public address first and the server's own network second (DNS
// rebinding). So the check sits inside the connection: the address that was
// checked is the address that is dialled, on every hop of a redirect.
//
// public-fetch-only.test.ts fails server code that opens a link another way.

import { lookup } from "node:dns/promises";
import { Agent as HttpsAgent } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { isPrivateAddress, webPageUrl } from "@homeup/core";
import { Agent, fetch as undiciFetch } from "undici";

const REDIRECTS_MAX = 4;

/** A link that was refused; the message is fit to show a person. */
export class PublicLinkError extends Error {}

/** Resolves a name for a connection, and refuses it when any of its addresses isn't public. */
export const publicLookup: LookupFunction = (host, options, callback) => {
  lookup(host, { all: true }).then(
    (found) => {
      if (found.length === 0 || found.some((a) => isPrivateAddress(a.address))) {
        callback(new PublicLinkError("That link can't be opened."), "", 0);
      } else if (options.all) {
        callback(null, found);
      } else {
        callback(null, found[0].address, found[0].family);
      }
    },
    () => callback(new PublicLinkError("That site couldn't be found."), "", 0)
  );
};

const agent = new Agent({ connect: { lookup: publicLookup } });

/** The same check for a library that takes a Node agent (web-push). Refuse an IP address in the link itself with `webPageUrl` first. */
export function publicHttpsAgent(): HttpsAgent {
  return new HttpsAgent({ lookup: publicLookup });
}

/** A fetch that only ever connects to a public address. It follows no redirect. */
export type Dial = (url: string | URL, init?: RequestInit) => Promise<Response>;

export const publicDial: Dial = async (raw, init) => {
  const url = new URL(raw);
  // A connection to an IP address never asks the lookup, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateAddress(host)) throw new PublicLinkError("That link can't be opened.");
  try {
    const res = await undiciFetch(url, {
      ...(init as Parameters<typeof undiciFetch>[1]),
      redirect: init?.redirect === "error" ? "error" : "manual",
      dispatcher: agent,
    });
    return res as unknown as Response;
  } catch (err) {
    const cause = err instanceof Error ? err.cause : null;
    throw cause instanceof PublicLinkError ? cause : err;
  }
};

export interface PublicFetchOptions {
  headers: Record<string, string>;
  /** For each hop. */
  timeoutMs: number;
  /** For tests. */
  dial?: Dial;
}

/** Opens a public web link and follows its redirects, each hop checked like the first. */
export async function fetchPublic(raw: string, { headers, timeoutMs, dial = publicDial }: PublicFetchOptions): Promise<{ url: URL; res: Response }> {
  let next = raw;
  for (let hop = 0; hop <= REDIRECTS_MAX; hop++) {
    const url = webPageUrl(next);
    if (!url) throw new PublicLinkError("That link can't be opened.");
    const res = await dial(url, { redirect: "manual", headers, signal: AbortSignal.timeout(timeoutMs) });
    const location = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !location) return { url, res };
    await res.body?.cancel();
    next = URL.canParse(location, url) ? new URL(location, url).toString() : "";
  }
  throw new PublicLinkError("The link redirected too many times.");
}

/** The body as text, cut at `max` bytes, so a huge page can't fill the server's memory. */
export async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value.subarray(0, max - bytes);
    bytes += chunk.byteLength;
    out += decoder.decode(chunk, { stream: true });
    if (bytes >= max) {
      await reader.cancel();
      break;
    }
  }
  return out;
}

/** The whole body, or null when it is bigger than `max` bytes (a file cut short is no use). */
export async function readWhole(res: Response, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(res.headers.get("content-length") ?? 0) > max) {
    await res.body?.cancel();
    return null;
  }
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(bytes);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}
