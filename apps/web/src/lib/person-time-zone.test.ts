// Whose day it is, on the server: one helper reads a person's zone, so the
// Assistant, the meal plan, imports and money summaries agree on "today".
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { personTimeZone, todayIn } from "./person-time-zone";

const repoRoot = path.resolve(__dirname, "../../../..");

function adminWith(timezone: string | null): SupabaseClient {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: timezone === null ? null : { timezone } }) };
  return { from: () => query } as unknown as SupabaseClient;
}

describe("a person's zone on the server", () => {
  it("is the one they have saved, else the default, never the server's UTC", async () => {
    expect(await personTimeZone(adminWith("America/New_York"), "noa")).toBe("America/New_York");
    expect(await personTimeZone(adminWith(null), "noa")).toBe("Australia/Sydney");
    expect(await personTimeZone(adminWith("Mars/Olympus"), "noa")).toBe("Australia/Sydney");
  });

  it("says today on their calendar", () => {
    const at = new Date("2026-12-23T22:00:00Z");
    expect(todayIn("Australia/Sydney", at)).toBe("2026-12-24");
    expect(todayIn("America/New_York", at)).toBe("2026-12-23");
  });

  it("is read in one place, with no fallback zone of its own anywhere else", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web/src"], { cwd: repoRoot, encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== "apps/web/src/lib/person-time-zone.ts");
    const own = /select\(\s*["'`]timezone["'`]|time_?zone\b[^\n;]*(?:\|\||\?\?)\s*["'][A-Z]/i;
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => own.test(readFileSync(path.join(repoRoot, f), "utf8")))).toEqual([]);
  });
});
