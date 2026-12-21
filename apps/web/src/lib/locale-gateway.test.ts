// Dates and number formats go through one door (HOUP-866, dates and formats
// gateway, epic HOUP-859).
//
// - A shown date or number gets its locale from core locale.ts
//   (displayLocale, formatDate, formatTime, dateTimeFormat, formatNumber), so
//   a change of locale rule (follow the household's region) is one file.
//   Code never names a locale itself: no "en-US", no Intl call with a literal
//   locale.
// - A person's "today" is their local day: date-utils todayISO / toISODate.
//   toISOString().slice(0, 10) gives the UTC day, which is yesterday or
//   tomorrow for part of every day away from UTC. UTC-anchored arithmetic and
//   server keys use locale.ts utcDayKey, which says so by name.
//
// The files below keep a hard-coded locale or a UTC day for a reason given
// next to each, with the number of lines. This list only shrinks: lower an
// entry when you fix one. A stale entry only warns (scripts/guard-baseline.mjs),
// so merge order cannot break main.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repoRoot = path.resolve(__dirname, "../../../..");

const GATEWAY = "packages/core/src/locale.ts";

function sourceFiles(): string[] {
  return execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"],
    { cwd: repoRoot, encoding: "utf8" },
  )
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes("__tests__"));
}

function codeLines(file: string): string[] {
  return readFileSync(path.join(repoRoot, file), "utf8")
    .split("\n")
    .map((line) => (/^\s*(\/\/|\*|\/\*)/.test(line) ? "" : line));
}

/** A locale tag in quotes ("en-US"), or an Intl or toLocale call whose locale is a literal ("en", "default"). */
const HARD_CODED_LOCALE = /["'`][a-z]{2}-[A-Z]{2}["'`]|(toLocale\w*String|DateTimeFormat|NumberFormat)\(\s*["'`]/;
const UTC_DAY = /\.toISOString\(\)\.slice\(\s*0\s*,\s*10\s*\)/;

const BASELINE: Record<string, { lines: number; reason: string }> = {
  "apps/web/src/lib/ai/parser.ts": {
    lines: 2,
    reason:
      "the AI parser's \"today\" is the server's UTC day: the route has no household time zone to pass yet, so near midnight a relative date can land a day off",
  },
  "packages/core/src/region/de.ts": {
    lines: 1,
    reason: "the German region's own money style, part of its region provider",
  },
  "packages/core/src/modules/costs/up-bank.ts": {
    lines: 1,
    reason: "the month name in the bank import range reads in the device's own language ('default')",
  },
};

function offenders(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const file of sourceFiles()) {
    if (file === GATEWAY) continue;
    for (const line of codeLines(file)) {
      if (HARD_CODED_LOCALE.test(line) || UTC_DAY.test(line)) found[file] = (found[file] ?? 0) + 1;
    }
  }
  return found;
}

describe("dates and formats gateway", () => {
  it("finds the source files", () => {
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(300);
    expect(files).toContain(GATEWAY);
  });

  it("names a locale or takes a UTC day only in locale.ts", () => {
    checkBaseline({
      name: "locale-gateway BASELINE (lines)",
      counts: offenders(),
      baseline: Object.fromEntries(Object.entries(BASELINE).map(([file, { lines }]) => [file, lines])),
      fix: "Format through core locale.ts, or list the file in BASELINE with its reason.",
    });
  });
});
