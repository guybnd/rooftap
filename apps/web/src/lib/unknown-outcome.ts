// A change whose answer never came may have been made all the same: a timeout
// or a dropped connection says nothing about what the other side did. Such a
// change must never read as "nothing happened, try again".

/** Thrown in place of the raw error when the outcome is unknown. */
export class UnknownOutcomeError extends Error {}

/** The request never left, so nothing was done. */
const NEVER_SENT = /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT/;
/** The database gave up on it and took it back. */
const ROLLED_BACK = /canceling statement/i;
const LOST =
  /TimeoutError|AbortError|timed[ -]?out|didn't answer in time|fetch failed|failed to fetch|socket hang up|\bterminated\b|other side closed|connection (was )?(closed|reset|lost)|ECONNRESET|ETIMEDOUT|EPIPE|UND_ERR|bad gateway|gateway time-?out/i;
/** MCP's own codes for a closed connection and a request that ran out of time. */
const LOST_MCP_CODES = [-32000, -32001];

/** Whether an error leaves it open if the request was carried out. */
export function outcomeUnknown(err: unknown): boolean {
  const said: string[] = [];
  let at: unknown = err;
  for (let depth = 0; at != null && depth < 4; depth++) {
    if (at instanceof UnknownOutcomeError) return true;
    if (typeof at !== "object") {
      said.push(String(at));
      break;
    }
    const e = at as { name?: unknown; message?: unknown; code?: unknown; cause?: unknown };
    // An HTTP 5xx: whatever sits in front of the server may have lost its answer.
    if (typeof e.code === "number" && (LOST_MCP_CODES.includes(e.code) || (e.code >= 500 && e.code < 600))) return true;
    said.push(...[e.name, e.message, e.code].filter((v) => typeof v === "string"));
    at = e.cause;
  }
  const text = said.join(" ");
  return LOST.test(text) && !NEVER_SENT.test(text) && !ROLLED_BACK.test(text);
}
