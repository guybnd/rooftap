import { SCRAPER_API, SERPAPI_API, SERPER_API } from "@homeup/core";

// Google search results and page scraping in one place (HOUP-862, gateway
// audit). The Assistant's web search and Shopper's price sources both use
// Serper or SerpApi through here, and the home search's listing reader uses
// ScraperAPI. Another search provider changes this file only.

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** One Serper call: `endpoint` is "search", "maps" or "shopping", `body` its JSON query. */
export function serperRequest(
  key: string,
  endpoint: "search" | "maps" | "shopping",
  body: Record<string, unknown>,
  { fetchImpl = fetch, timeoutMs }: { fetchImpl?: Fetcher; timeoutMs?: number } = {}
): Promise<Response> {
  return fetchImpl(`${SERPER_API}/${endpoint}`, {
    method: "POST",
    headers: { "X-API-KEY": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
  });
}

/** One SerpApi search; `params` holds the engine and query, the key is added here. */
export function serpapiRequest(
  key: string,
  params: Record<string, string>,
  { fetchImpl = fetch, timeoutMs }: { fetchImpl?: Fetcher; timeoutMs?: number } = {}
): Promise<Response> {
  const query = new URLSearchParams({ ...params, api_key: key });
  return fetchImpl(`${SERPAPI_API}/search.json?${query}`, timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : undefined);
}

/** A page's HTML through ScraperAPI, rendered in a browser. */
export function scraperRequest(key: string, url: string, { timeoutMs }: { timeoutMs: number }): Promise<Response> {
  const params = new URLSearchParams({ api_key: key, url, render: "true" });
  return fetch(`${SCRAPER_API}?${params}`, { signal: AbortSignal.timeout(timeoutMs) });
}
