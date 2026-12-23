// A deleted to-do stays in the table with `deleted = true` so every device
// hears about it. Code that lists to-dos straight from the server must leave
// those rows out, or a deleted one still counts as overdue or gets a push.
//
// Each read of `household_tasks` that asks for open rows (`done` is false) must
// also filter `deleted`. The synced store and the Assistant's `db` do it for you.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

function sources(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web/src", "apps/mobile/src", "packages/core/src", "supabase/functions"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
}

/** Every `.from("household_tasks")` chain, up to the end of its statement. */
function openTaskReads(text: string): string[] {
  return [...text.matchAll(/\.from\(["'`]household_tasks["'`]\)[\s\S]*?;/g)]
    .map((m) => m[0])
    .filter((chain) => /\.eq\(["'`]done["'`],\s*false\)/.test(chain) && !/\.update\(/.test(chain));
}

describe("open to-dos read from the server", () => {
  const reads = sources().flatMap((file) => openTaskReads(readFileSync(path.join(repoRoot, file), "utf8")).map((chain) => ({ file, chain })));

  it("finds the reads", () => {
    expect(reads.map((r) => r.file)).toContain("supabase/functions/notify-due-reminders/index.ts");
  });

  it("leave out deleted ones", () => {
    expect(reads.filter((r) => !/["'`]deleted["'`]/.test(r.chain)).map((r) => r.file)).toEqual([]);
  });
});
