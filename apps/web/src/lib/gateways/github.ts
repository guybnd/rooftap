import { GITHUB_API } from "@homeup/core";

// GitHub's API in one place (HOUP-862, gateway audit): feedback and crash
// issues, and the release lookups for app and server updates. Another issue
// tracker or release host changes this file only.

/**
 * One GitHub API call: `path` starts at the API root ("/repos/o/r/issues").
 * Sends JSON when `body` is given and the token when there is one. Throws on
 * a network error or timeout, as fetch does; callers decide what that means.
 */
export function githubRequest(
  path: string,
  {
    method = "GET",
    token,
    body,
    timeoutMs,
    fetchImpl = fetch,
  }: { method?: string; token?: string; body?: unknown; timeoutMs: number; fetchImpl?: typeof fetch }
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Rooftap",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetchImpl(`${GITHUB_API}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}
