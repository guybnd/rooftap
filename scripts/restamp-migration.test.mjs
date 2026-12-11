import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addHours, planRestamp, rewriteText } from "./restamp-migration.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "restamp-migration.mjs");

test("addHours rolls over days and months in UTC", () => {
  assert.equal(addHours("20261211170000", 1), "20261211180000");
  assert.equal(addHours("20261231233000", 1), "20270101003000");
});

test("a branch migration after main's newest stays put", () => {
  const { moves } = planRestamp(["20261211160000_a.sql"], ["20261211170000_mine.sql"]);
  assert.deepEqual(moves, []);
});

test("a timestamp clash with main moves after main's newest", () => {
  const { moves } = planRestamp(["20261211160000_a.sql", "20261211170000_comment_reads.sql"], ["20261211170000_updates.sql"]);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].to, "20261211180000_updates.sql");
  assert.equal(moves[0].clash, true);
});

test("an older timestamp moves, and later branch migrations keep their order", () => {
  const { moves } = planRestamp(
    ["20261211150000_just_me_files.sql", "20261211160000_b.sql"],
    ["20261211140000_first.sql", "20261211163000_second.sql"],
  );
  assert.deepEqual(
    moves.map((m) => m.to),
    ["20261211170000_first.sql", "20261211180000_second.sql"],
  );
});

test("rewriteText changes named references, and bare stamps only when asked", () => {
  const moves = [{ oldTs: "20261211170000", newTs: "20261211180000", name: "updates" }];
  const src = "minSchema: '20261211170000_updates', // servers from before 20261211170000; 20261211170000_updates_more; 202612111700001";
  assert.equal(
    rewriteText(src, moves),
    "minSchema: '20261211180000_updates', // servers from before 20261211170000; 20261211170000_updates_more; 202612111700001",
  );
  assert.equal(
    rewriteText(src, moves, new Set(["20261211170000"])),
    "minSchema: '20261211180000_updates', // servers from before 20261211180000; 20261211180000_updates_more; 202612111700001",
  );
});

test("a chain of moves rewrites each stamp once", () => {
  const { moves } = planRestamp(["20261211120000_main.sql"], ["20261211100000_a.sql", "20261211130000_b.sql"]);
  assert.deepEqual(moves.map((m) => m.to), ["20261211130000_a.sql", "20261211140000_b.sql"]);
  const bare = new Set(moves.map((m) => m.oldTs));
  assert.equal(
    rewriteText("a needs 20261211100000; b needs 20261211130000; '20261211130000_b'", moves, bare),
    "a needs 20261211130000; b needs 20261211140000; '20261211140000_b'",
  );
});

function sh(cwd, cmd, args) {
  return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function repoWithClash() {
  const dir = mkdtempSync(path.join(tmpdir(), "restamp-"));
  const g = (...a) => sh(dir, "git", a);
  g("init", "-q", "-b", "main");
  g("config", "user.email", "t@example.com");
  g("config", "user.name", "t");
  mkdirSync(path.join(dir, "supabase/migrations"), { recursive: true });
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(path.join(dir, "supabase/migrations/20261211160000_base.sql"), "select 1;\n");
  writeFileSync(path.join(dir, "src/features.ts"), "export const f = ['20261211160000_base'];\n");
  g("add", "-A");
  g("commit", "-qm", "base");
  g("checkout", "-qb", "feature");
  writeFileSync(path.join(dir, "supabase/migrations/20261211170000_updates.sql"), "-- 20261211170000_updates\nselect 2;\n");
  writeFileSync(path.join(dir, "src/manifest.ts"), "// needs 20261211170000\nexport const minSchema = '20261211170000_updates';\n");
  g("add", "-A");
  g("commit", "-qm", "feature");
  g("checkout", "-q", "main");
  writeFileSync(path.join(dir, "supabase/migrations/20261211170000_comment_reads.sql"), "select 3;\n");
  g("add", "-A");
  g("commit", "-qm", "main takes the slot");
  g("checkout", "-q", "feature");
  g("merge", "-q", "--no-edit", "main");
  return dir;
}

test("end to end: --check fails on a clash, restamp fixes it and its references", () => {
  const dir = repoWithClash();
  try {
    assert.throws(() => sh(dir, process.execPath, [SCRIPT, "--check", "--base", "main"]), /share a timestamp|must sort after/);
    const out = sh(dir, process.execPath, [SCRIPT, "--base", "main"]);
    assert.match(out, /moved 20261211170000_updates\.sql -> 20261211180000_updates\.sql/);
    assert.deepEqual(readdirSync(path.join(dir, "supabase/migrations")).sort(), [
      "20261211160000_base.sql",
      "20261211170000_comment_reads.sql",
      "20261211180000_updates.sql",
    ]);
    assert.match(readFileSync(path.join(dir, "supabase/migrations/20261211180000_updates.sql"), "utf8"), /^-- 20261211180000_updates/);
    const manifest = readFileSync(path.join(dir, "src/manifest.ts"), "utf8");
    assert.match(manifest, /minSchema = '20261211180000_updates'/);
    // Main owns 20261211170000 now, so the bare stamp is left for a person.
    assert.match(manifest, /needs 20261211170000/);
    assert.equal(readFileSync(path.join(dir, "src/features.ts"), "utf8"), "export const f = ['20261211160000_base'];\n");
    assert.match(sh(dir, process.execPath, [SCRIPT, "--check", "--base", "main"]), /Migration order OK/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
