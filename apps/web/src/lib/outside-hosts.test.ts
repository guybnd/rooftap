// Outside services go through one gateway each (HOUP-860, HOUP-862, gateway
// audit). Their addresses live in core's hosts.ts, and each address may be
// imported only by its gateway, so swapping a provider changes one file.
// This fails:
// - an address from hosts.ts written out anywhere else in the apps, the
//   packages or the Edge Functions (links for people, such as a source's
//   `homepage`, and comments are fine);
// - a hosts.ts constant imported outside its gateway.
// The Edge Functions (Deno) can't import core, so their twins keep a copy of
// the few addresses they call, which must match.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as core from "@homeup/core";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");
const HOSTS_FILE = "packages/core/src/hosts.ts";

/** Each address constant and the files that may import it: its gateway, and core's key checks where they test a key. */
const GATEWAYS: Record<string, readonly string[]> = {
  OFFICIAL_SERVER_ORIGIN: ["apps/mobile/src/lib/server-config.ts", "apps/web/src/lib/crash-reports.ts", "apps/web/src/components/landing/content.ts"],
  EXPO_PUSH_SEND_URL: ["apps/web/src/lib/push.ts"],
  MAPBOX_API: ["apps/web/src/lib/gateways/maps.ts", "packages/core/src/key-validation.ts"],
  OPEN_METEO_API: ["packages/core/src/weather-tips.ts"],
  GOOGLE_OAUTH_API: ["apps/web/src/lib/google-calendar.ts", "packages/core/src/key-validation.ts"],
  GOOGLE_CALENDAR_API: ["apps/web/src/lib/google-calendar.ts"],
  GOOGLE_CALENDAR_SCOPES: ["apps/web/src/app/(auth)/calendar-callback/route.ts", "apps/web/src/components/calendar-setup.tsx"],
  GITHUB_API: ["apps/web/src/lib/gateways/github.ts"],
  OVERPASS_ENDPOINTS: ["apps/web/src/lib/gateways/overpass.ts"],
  SERPER_API: ["apps/web/src/lib/gateways/web-search.ts"],
  SERPAPI_API: ["apps/web/src/lib/gateways/web-search.ts"],
  SCRAPER_API: ["apps/web/src/lib/gateways/web-search.ts", "packages/core/src/key-validation.ts"],
  TELEGRAM_API: ["apps/web/src/lib/assistant/telegram.ts"],
  UP_API: ["packages/core/src/modules/costs/up-bank.ts"],
};

/** Edge Function twins and the addresses each may keep a copy of. */
const DENO_TWINS: Record<string, readonly string[]> = {
  "supabase/functions/_shared/send-push.ts": ["EXPO_PUSH_SEND_URL"],
  "supabase/functions/_shared/google-calendar.ts": ["GOOGLE_OAUTH_API", "GOOGLE_CALENDAR_API"],
  "supabase/functions/_shared/event-forecast.ts": ["OPEN_METEO_API"],
};

function addresses(name: string): string[] {
  const value = (core as Record<string, unknown>)[name];
  if (typeof value === "string") return name === "GOOGLE_CALENDAR_SCOPES" ? value.split(" ") : [value];
  if (Array.isArray(value)) return value as string[];
  throw new Error(`${name} is not exported from @homeup/core`);
}

function codeFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages", "supabase/functions"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.(ts|tsx|js|mjs)$/.test(f) && !f.includes("node_modules"));
}

const isNote = (line: string) => /^\s*(\/\/|\*|\/\*)/.test(line) || /\bhomepage:/.test(line);

describe("outside services go through their gateway", () => {
  const files = codeFiles();
  const sources = new Map(files.map((f) => [f, readFileSync(path.join(repoRoot, f), "utf8")]));

  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it("lists every address constant in hosts.ts", () => {
    const declared = [...sources.get(HOSTS_FILE)!.matchAll(/^export const (\w+)/gm)].map((m) => m[1]).sort();
    expect(declared).toEqual(Object.keys(GATEWAYS).sort());
  });

  it("writes the addresses out only in hosts.ts and the Edge Function twins", () => {
    // Built once: a URL and a pattern made again for every line took this test
    // past its time limit on a busy machine.
    const rules = Object.keys(GATEWAYS).flatMap((name) =>
      addresses(name).map((address) => {
        // The bare host too, so an address written without its scheme is
        // caught (right after a quote or a slash; a host named in UI copy is fine).
        const host = name === "GOOGLE_CALENDAR_SCOPES" ? null : new URL(address).host;
        const bare = host ? new RegExp(`(?<=[/"'\`])${host.replace(/\./g, "\\.")}`) : null;
        return { name, address, host, bare };
      })
    );
    const found: string[] = [];
    for (const [file, src] of sources) {
      if (file === HOSTS_FILE) continue;
      const kept = new Set((DENO_TWINS[file] ?? []).flatMap(addresses));
      const named = rules.filter((r) => !kept.has(r.address) && (src.includes(r.address) || (r.host !== null && src.includes(r.host))));
      if (named.length === 0) continue;
      src.split("\n").forEach((line, i) => {
        if (isNote(line)) return;
        for (const { name, address, bare } of named) {
          if (line.includes(address) || bare?.test(line)) found.push(`${file}:${i + 1} ${name}`);
        }
      });
    }
    expect(found).toEqual([]);
  });

  it("imports each address only in its gateway", () => {
    const found: string[] = [];
    for (const [file, src] of sources) {
      if (file === HOSTS_FILE) continue;
      for (const [name, allowed] of Object.entries(GATEWAYS)) {
        if (allowed.includes(file)) continue;
        if (new RegExp(`\\b${name}\\b`).test(src) && /from ["'](@homeup\/core|[./]+hosts)["']/.test(src)) found.push(`${file} ${name}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("keeps the Edge Functions' copies the same as core's", () => {
    const missing: string[] = [];
    for (const [file, names] of Object.entries(DENO_TWINS)) {
      for (const name of names) {
        for (const address of addresses(name)) if (!sources.get(file)!.includes(address)) missing.push(`${file} ${name}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
