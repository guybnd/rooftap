// Copy every hosted file from one store to another (.docs/r2-storage.md,
// "Copy existing files"). Works between Supabase Storage and any
// S3-compatible store (R2, AWS S3, B2, MinIO), in either direction.
//
//   node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs                    # dry run, Supabase to the S3 store
//   node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --apply            # copy
//   node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --from s3 --to supabase --apply
//   node --env-file=apps/web/.env.local scripts/storage/copy-files.mjs --from s3 --to s3-target --apply
//     (one S3 store to another, such as R2 to AWS S3: the target's settings are
//     TARGET_FILE_STORE_ENDPOINT, _BUCKET, _ACCESS_KEY_ID, _SECRET_ACCESS_KEY, _REGION)
//   ... --buckets documents,recipe-photos      # only these buckets
//   ... --move-listing-pdfs                    # also put older listing PDF pictures in their household's folder
//
// Safety:
// - Never deletes anything, in either store. The originals stay as the backup.
// - Every copy is checked: the destination's MD5 must match the source's bytes.
// - Safe to run again: a file already at the destination with the same MD5 is
//   skipped. A different file there is reported and left alone, never overwritten.
// - --move-listing-pdfs copies each older picture to "pdf-extracts/<household>/<file>"
//   in BOTH stores (so apps on either store find it), then points its photos rows at
//   the new path. The report keeps every row's old value, to put it back by hand.
//
// Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, and
// the S3 store's settings: FILE_STORE_* or, for R2, the four R2_* values.

import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { s3ConfigFromEnv } from "../../apps/web/src/lib/r2-sign.mjs";
import { ALL_BUCKETS, copyFile, eachLimited, planListingPdfMoves, s3Store, supabaseStore } from "./file-copy-lib.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const apply = flag("--apply");
const fromName = option("--from", "supabase");
const toName = option("--to", "s3");
const buckets = option("--buckets", ALL_BUCKETS.join(",")).split(",").filter(Boolean);
const CONCURRENCY = 4;

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const s3 = s3ConfigFromEnv(process.env);
const STORE_NAMES = ["supabase", "s3", "s3-target"];
const usesTarget = fromName === "s3-target" || toName === "s3-target";
const s3Target = usesTarget ? s3ConfigFromEnv(targetEnv(process.env)) : null;
if (!supabaseUrl || !serviceKey || !s3 || (usesTarget && !s3Target)) {
  console.error(
    "Missing env: SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and FILE_STORE_* or R2_* are all needed" +
      (usesTarget ? ", plus TARGET_FILE_STORE_* for s3-target." : "."),
  );
  process.exit(1);
}
const unknown = buckets.filter((b) => !ALL_BUCKETS.includes(b));
if (fromName === toName || ![fromName, toName].every((n) => STORE_NAMES.includes(n)) || unknown.length) {
  console.error(`Use --from and --to with two of ${STORE_NAMES.join(", ")}, and buckets from: ${ALL_BUCKETS.join(", ")}.`);
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const stores = { supabase: supabaseStore(supabase), s3: s3Store(s3), ...(s3Target ? { "s3-target": s3Store(s3Target) } : {}) };
const from = stores[fromName];
const to = stores[toName];

/** The FILE_STORE_* settings of the second S3 store, read from TARGET_FILE_STORE_*. */
function targetEnv(env) {
  const out = {};
  for (const name of ["ENDPOINT", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "REGION"]) {
    const value = env[`TARGET_FILE_STORE_${name}`];
    if (value) out[`FILE_STORE_${name}`] = value;
  }
  return out;
}

const reportFile = `storage-copy-report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
const report = { from: fromName, to: toName, apply, startedAt: new Date().toISOString(), copies: [], moves: [], skippedMoves: [] };

// 1. Copy every file, one to one (same key in both stores).
const objects = (await Promise.all(buckets.map((b) => from.list(b)))).flat();
const megabytes = (objects.reduce((n, o) => n + (o.size ?? 0), 0) / 1024 / 1024).toFixed(1);
console.log(`${objects.length} files (${megabytes} MB) in ${buckets.join(", ")}, ${fromName} to ${toName}. ${apply ? "Copying." : "Dry run: pass --apply to copy."}`);
report.copies = await eachLimited(objects, CONCURRENCY, (obj) => copyFile(from, to, obj, { apply }));
for (const r of report.copies) if (r.outcome === "failed") console.error(`FAILED  ${r.bucket}/${r.path}: ${r.error}`);
// Written after each step, so a crash later still leaves a record of what was copied.
const save = () => writeFileSync(reportFile, JSON.stringify(report, null, 2));
save();

// 2. Older listing PDF pictures into their household's folder.
if (flag("--move-listing-pdfs") && buckets.includes("apartment-photos")) {
  // Every photo row that names a listing PDF picture, a page at a time.
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("photos")
      .select("id, storage_path, apartments(group_id)")
      .like("storage_path", "%pdf-extracts%")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`photos: ${error.message}`);
    rows.push(...(data ?? []).map((r) => ({ id: r.id, storage_path: r.storage_path, group_id: r.apartments?.group_id ?? null })));
    if (!data || data.length < 1000) break;
  }
  console.log(`${rows.length} photo rows name a listing PDF picture.`);
  const { moves, skipped } = planListingPdfMoves(rows);
  report.skippedMoves = skipped;
  console.log(`${moves.length} older listing PDF pictures to move into household folders, ${skipped.length} left alone.`);
  report.moves = await eachLimited(moves, CONCURRENCY, async (move) => {
    const file = { bucket: "apartment-photos", path: move.from, mimeType: "image/jpeg" };
    // The new path in both stores, from whichever holds the picture.
    const holder = (await stores.supabase.head(file.bucket, move.from)) ? stores.supabase : stores.s3;
    const outcomes = [];
    for (const store of [stores.supabase, stores.s3]) outcomes.push(await copyFile(holder, store, file, { apply, toPath: move.to }));
    if (!apply) return "would-move";
    for (const row of move.rows) {
      // Only while the row still holds what was read (a link may differ only in its token).
      const { data: changed, error: upError } = await supabase
        .from("photos")
        .update({ storage_path: move.to })
        .eq("id", row.id)
        .like("storage_path", `${row.old.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
        .select("id");
      if (upError) throw new Error(`photos ${row.id}: ${upError.message}`);
      if (!changed?.length) throw new Error(`photos ${row.id}: changed or gone since it was read, left alone`);
    }
    return `moved (${outcomes.join(", ")})`;
  });
  for (const m of report.moves) if (m.outcome === "failed") console.error(`FAILED  move ${m.from}: ${m.error}`);
}

const count = (list, outcome) => list.filter((r) => (outcome instanceof RegExp ? outcome.test(r.outcome) : r.outcome === outcome)).length;
save();
console.log(
  `Copies: ${count(report.copies, "copied")} copied, ${count(report.copies, "skipped")} already there, ${count(report.copies, "would-copy")} would copy, ${count(report.copies, "failed")} failed.`,
);
if (report.moves.length) console.log(`Moves: ${count(report.moves, /^moved/)} moved, ${count(report.moves, "would-move")} would move, ${count(report.moves, "failed")} failed.`);
console.log(`Report: ${reportFile}. Nothing was deleted.`);
process.exit(count(report.copies, "failed") + count(report.moves, "failed") ? 1 : 0);
