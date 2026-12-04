import { createHash } from "node:crypto";

// Pure helpers for the demo account (lib/demo-account/reset.ts): they turn the
// landing demo's fixtures (landing-static/demo/fixtures.ts), which use short
// ids ("t-bins") and dates relative to the moment the module loaded, into rows
// the database takes: uuids that stay the same every night, and dates moved to
// today. The fixtures must load with the household's zone as the local
// zone (reset.ts), so a fixture time of 19:00 is 19:00 at home.

/** A uuid that is the same for the same fixture id on every run. */
export function demoUuid(fixtureId: string): string {
  const h = createHash("sha256").update(`rooftap-demo:${fixtureId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const DATE_IN_TEXT = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

const pad = (n: number) => String(n).padStart(2, "0");

function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  const [a, b] = [from, to].map((s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
}

/** The calendar date in `timeZone` at `at`, YYYY-MM-DD. */
export function dateIn(timeZone: string, at: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export interface Retime {
  /**
   * Days to move every date by: today in the household minus the day the
   * fixtures were made. 0 unless the module loaded on an earlier day.
   */
  days: number;
}

/** Moves one fixture value on by `r.days`. */
function retimeString(s: string, r: Retime): string {
  if (r.days === 0) return s;
  if (DATE_ONLY.test(s)) return addDays(s, r.days);
  if (DATE_TIME.test(s)) return new Date(new Date(s).getTime() + r.days * 86_400_000).toISOString();
  return s.replace(DATE_IN_TEXT, (whole) => addDays(whole, r.days));
}

/**
 * One fixture row as a database row: known fixture ids become their uuid
 * (also inside keys and paths such as "cost-reminder:c-insurance:contract"), and dates
 * move to today. Arrays and objects (quotes, hidden_from) are walked too.
 */
export function toDbValue(value: unknown, ids: ReadonlySet<string>, r: Retime): unknown {
  if (typeof value === "string") {
    if (ids.has(value)) return demoUuid(value);
    if (!DATE_TIME.test(value) && /[:/]/.test(value)) {
      // "cost-reminder:c-insurance:contract", "demo-home/d-lease.pdf"
      const parts = value.split(/([:/])/);
      if (parts.some((p) => ids.has(p))) return parts.map((p) => (ids.has(p) ? demoUuid(p) : p)).join("");
    }
    return retimeString(value, r);
  }
  if (Array.isArray(value)) return value.map((v) => toDbValue(v, ids, r));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toDbValue(v, ids, r)]));
  }
  return value;
}
