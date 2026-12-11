// Our own outside addresses live in core's hosts.ts (HOUP-860, gateway
// audit), so moving the hosted service or the push relay changes one file.
// This fails one written out anywhere else in the apps, packages or Edge
// Functions. The Edge Functions (Deno) can't import core, so the push
// sender keeps a copy, which must match.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { EXPO_PUSH_SEND_URL, OFFICIAL_SERVER_ORIGIN } from "@homeup/core";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");
const HOSTS_FILE = "packages/core/src/hosts.ts";
const DENO_PUSH_TWIN = "supabase/functions/_shared/send-push.ts";

function codeFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages", "supabase/functions"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes("node_modules"));
}

describe("outside addresses come from core hosts.ts", () => {
  it("finds the source files", () => {
    expect(codeFiles().length).toBeGreaterThan(500);
  });

  it("writes the hosted server and push relay addresses nowhere else", () => {
    const hosts = [new URL(OFFICIAL_SERVER_ORIGIN).host, new URL(EXPO_PUSH_SEND_URL).host];
    const found: string[] = [];
    for (const file of codeFiles()) {
      if (file === HOSTS_FILE || file === DENO_PUSH_TWIN) continue;
      const src = readFileSync(path.join(repoRoot, file), "utf8");
      for (const host of hosts) if (src.includes(host)) found.push(`${file}: ${host}`);
    }
    expect(found).toEqual([]);
  });

  it("keeps the Edge Functions' push address the same as core's", () => {
    const twin = readFileSync(path.join(repoRoot, DENO_PUSH_TWIN), "utf8");
    expect(twin).toContain(`"${EXPO_PUSH_SEND_URL}"`);
  });
});
