#!/usr/bin/env node
// Keeps this branch's new migrations after main's newest one.
//
// `supabase db push` refuses a migration that sorts before the last one in
// production's history, and two files with the same timestamp clash on
// schema_migrations' primary key (.docs/deployment.md). When another
// PR merges a migration first, this branch has to move its own.
//
//   npm run restamp            move this branch's migrations after main's
//                              newest one and fix every reference to them
//   npm run restamp -- --check report only; exit 1 when a move is needed
//
// "This branch's migrations" are the files under supabase/migrations/ that
// the base branch (origin/main, or --base <ref>) does not have. A file keeps
// its name after the timestamp. References to "<timestamp>_<name>" (a
// manifest's minSchema, server-features.ts) are rewritten in every tracked
// file. A bare timestamp is rewritten only in files this branch changed, and
// only when main has no migration with that timestamp; otherwise it is listed
// for you to check.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MIGRATIONS_DIR = "supabase/migrations";
// Names are letters, digits and underscores, so references can be found
// in text; --check reports any other file name.
const MIGRATION_RE = /^(\d{14})_([A-Za-z0-9_]+)\.sql$/;

/** Splits "20261211170000_comment_reads.sql" into its timestamp and name. */
export function parseMigration(file) {
  const m = MIGRATION_RE.exec(path.posix.basename(file));
  return m ? { file: path.posix.basename(file), ts: m[1], name: m[2] } : null;
}

/** Adds whole hours to a YYYYMMDDHHMMSS timestamp, read as UTC. */
export function addHours(ts, hours) {
  const d = new Date(
    Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8), +ts.slice(8, 10), +ts.slice(10, 12), +ts.slice(12, 14)),
  );
  d.setUTCHours(d.getUTCHours() + hours);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

/**
 * Plans the moves. `baseFiles` are the base branch's migration file names,
 * `branchFiles` the ones only this branch has. Returns one entry per branch
 * file that must move, in order, each an hour after the one before it, so
 * several migrations keep their order. Pure, for the tests.
 */
export function planRestamp(baseFiles, branchFiles) {
  const base = baseFiles.map(parseMigration).filter(Boolean);
  const baseStamps = new Set(base.map((m) => m.ts));
  const newest = base.map((m) => m.ts).sort().at(-1) ?? "00000000000000";
  const ours = branchFiles.map(parseMigration).filter(Boolean).sort((a, b) => a.ts.localeCompare(b.ts) || a.name.localeCompare(b.name));
  const moves = [];
  let floor = newest;
  const taken = new Set();
  for (const m of ours) {
    if (m.ts > floor && !baseStamps.has(m.ts) && !taken.has(m.ts)) {
      floor = m.ts;
      taken.add(m.ts);
      continue;
    }
    const ts = addHours(floor, 1);
    moves.push({ from: m.file, to: `${ts}_${m.name}.sql`, oldTs: m.ts, newTs: ts, name: m.name, clash: baseStamps.has(m.ts) });
    floor = ts;
    taken.add(ts);
  }
  return { newest, moves };
}

/**
 * Rewrites "<oldTs>_<name>" references for every move, and bare timestamps
 * for the moves in `bare` (a set of old timestamps). One pass, so a move whose
 * new timestamp is another move's old one is never rewritten twice.
 */
export function rewriteText(text, moves, bare = new Set()) {
  const named = new Map(moves.map((m) => [`${m.oldTs}_${m.name}`, `${m.newTs}_${m.name}`]));
  const stamps = new Map(moves.filter((m) => bare.has(m.oldTs)).map((m) => [m.oldTs, m.newTs]));
  return text.replace(/(?<!\d)(\d{14})(?!\d)(_[A-Za-z0-9_]+)?/g, (all, ts, name) => {
    if (name) {
      // `name` is the whole run of name characters, so only an exact match counts.
      for (const [from, to] of named) {
        if (all.startsWith(from) && (all.length === from.length || !/[A-Za-z0-9_]/.test(all[from.length] ?? ""))) return to + all.slice(from.length);
      }
    }
    if (stamps.has(ts)) return stamps.get(ts) + all.slice(14);
    return all;
  });
}

function git(args, opts = {}) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", opts.quiet ? "ignore" : "inherit"], ...opts });
}

function lines(s) {
  return s.split("\n").map((l) => l.trim()).filter(Boolean);
}

function main(argv) {
  const check = argv.includes("--check");
  const bi = argv.indexOf("--base");
  const baseRef = bi >= 0 ? argv[bi + 1] : "origin/main";
  const root = git(["rev-parse", "--show-toplevel"]).trim();
  process.chdir(root);

  if (bi < 0) {
    try {
      // A shallow CI checkout only needs main's tree, not its history.
      const shallow = git(["rev-parse", "--is-shallow-repository"]).trim() === "true";
      git(["fetch", "--quiet", "--no-tags", ...(shallow ? ["--depth=1"] : []), "origin", "+refs/heads/main:refs/remotes/origin/main"], { quiet: true });
    } catch {
      if (check) {
        console.error("::error::restamp --check could not fetch origin/main, so it cannot compare migrations.");
        process.exit(1);
      }
      console.warn("restamp: could not fetch origin/main; using the copy you have");
    }
  }

  const baseFiles = lines(git(["ls-tree", "--name-only", `${baseRef}:${MIGRATIONS_DIR}`])).filter((f) => parseMigration(f));
  const baseSet = new Set(baseFiles);
  const headFiles = lines(git(["ls-files", MIGRATIONS_DIR])).map((f) => path.posix.basename(f)).filter((f) => parseMigration(f));
  const branchFiles = headFiles.filter((f) => !baseSet.has(f));

  // Two files with one timestamp in this tree clash on schema_migrations,
  // even when neither is new on this branch.
  const byTs = new Map();
  for (const f of headFiles) {
    const { ts } = parseMigration(f);
    byTs.set(ts, [...(byTs.get(ts) ?? []), f]);
  }
  const dupes = [...byTs.values()].filter((fs) => fs.length > 1);

  const { newest, moves } = planRestamp(baseFiles, branchFiles);
  const odd = lines(git(["ls-files", MIGRATIONS_DIR])).filter((f) => /\.sql$/.test(f) && !parseMigration(f));

  if (check) {
    let bad = false;
    for (const f of odd) {
      console.error(`::error::${f} must be named <14-digit timestamp>_<letters, digits, underscores>.sql, so this check can order it and restamp can find references to it.`);
      bad = true;
    }
    for (const fs of dupes) {
      console.error(`::error::Migrations share a timestamp: ${fs.join(", ")}. Run \`npm run restamp\`.`);
      bad = true;
    }
    for (const m of moves) {
      console.error(`::error::${m.from} must sort after ${baseRef}'s newest migration (${newest}). Run \`npm run restamp\` (it would become ${m.to}).`);
      bad = true;
    }
    if (!bad) console.log(`Migration order OK: ${branchFiles.length} new on this branch, all after ${newest}.`);
    process.exitCode = bad ? 1 : 0;
    return;
  }

  if (moves.length === 0) {
    console.log(`Nothing to move: this branch's ${branchFiles.length} migration(s) already sort after ${newest}.`);
    return;
  }

  const mergeBase = git(["merge-base", baseRef, "HEAD"]).trim();
  const changed = new Set(lines(git(["diff", "--name-only", mergeBase])).concat(lines(git(["ls-files", "--others", "--exclude-standard"]))));
  const tracked = lines(git(["ls-files"]));
  const baseStamps = new Set(baseFiles.map((f) => parseMigration(f).ts));

  for (const m of moves) {
    git(["mv", path.posix.join(MIGRATIONS_DIR, m.from), path.posix.join(MIGRATIONS_DIR, m.to)]);
    console.log(`moved ${m.from} -> ${m.to}`);
  }

  const leftovers = [];
  const movedPaths = moves.map((m) => path.posix.join(MIGRATIONS_DIR, m.to));
  for (const file of new Set(tracked.concat([...changed], movedPaths))) {
    if (file.startsWith(`${MIGRATIONS_DIR}/`) && !file.endsWith(".sql")) continue;
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (text.includes("\u0000")) continue;
    const mine = changed.has(file) || movedPaths.includes(file);
    const bare = new Set(
      mine && file !== "packages/core/src/database.types.ts" ? moves.filter((m) => !baseStamps.has(m.oldTs)).map((m) => m.oldTs) : [],
    );
    const next = rewriteText(text, moves, bare);
    if (mine) {
      for (const m of moves) {
        // In a chain, one move's new stamp is another's old one: not a leftover.
        if (bare.has(m.oldTs) || moves.some((o) => o.newTs === m.oldTs)) continue;
        if (new RegExp(`(?<!\\d)${m.oldTs}(?!\\d)`).test(next)) leftovers.push(`${file}: still names ${m.oldTs}`);
      }
    }
    if (next !== text) {
      writeFileSync(file, next);
      console.log(`updated references in ${file}`);
    }
  }

  for (const l of [...new Set(leftovers)]) console.warn(`check by hand: ${l}`);
  console.log("\nNext: run `npm run db:types` (its header must name the newest migration), then commit.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
