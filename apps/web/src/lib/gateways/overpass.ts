import { OVERPASS_ENDPOINTS } from "@homeup/core";

// OpenStreetMap's Overpass API in one place (HOUP-862, gateway audit): the
// home search's nearby places and Shopper's store branches both ask through
// here, trying each public mirror in turn.

export interface OverpassElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/**
 * The elements an Overpass QL query finds, from the first mirror that
 * answers. Throws when every mirror fails. `fetchImpl` lets a caller with its
 * own limits (Shopper's sources) send the requests; that caller sets its own
 * User-Agent, and with `failover: false` asks the first mirror only, so one
 * lookup costs one call of its per-minute budget and its errors pass through.
 */
export async function queryOverpass(
  query: string,
  {
    fetchImpl,
    timeoutMs = 15_000,
    userAgent = "Rooftap/1.0",
    failover = true,
  }: {
    fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
    timeoutMs?: number;
    userAgent?: string;
    failover?: boolean;
  } = {}
): Promise<OverpassElement[]> {
  const body = `data=${encodeURIComponent(query)}`;
  const ask = async (endpoint: string): Promise<Response> =>
    fetchImpl
      ? fetchImpl(endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(timeoutMs) })
      : fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": userAgent },
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
  const read = async (res: Response) => ((await res.json()) as { elements?: OverpassElement[] }).elements ?? [];
  if (!failover) {
    const res = await ask(OVERPASS_ENDPOINTS[0]);
    if (!res.ok) throw new Error(`Overpass answered ${res.status}`);
    return read(res);
  }
  let last = "no mirror answered";
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await ask(endpoint);
      if (res.ok) return await read(res);
      last = `Overpass answered ${res.status}`;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`All Overpass mirrors failed: ${last}`);
}
