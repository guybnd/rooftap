import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// HOUP-851: a "Just me" file (a document or an older cost receipt) is seen
// only by the person who uploaded it. These checks read the newest policy for
// each rule, so a later migration that drops the private check fails here.
// The policies were run as two members on a local database (PR text).
const repoRoot = path.resolve(__dirname, "../../../..");
const dir = path.join(repoRoot, "supabase/migrations");

function newestPolicy(name: string): string {
  const marker = `create policy "${name}"`;
  const file = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .filter((f) => readFileSync(path.join(dir, f), "utf8").includes(marker))
    .at(-1)!;
  const sql = readFileSync(path.join(dir, file), "utf8");
  const start = sql.indexOf(marker);
  return sql.slice(start, sql.indexOf(";", start));
}

const OWNER_ONLY = /not private or uploaded_by = auth\.uid\(\)/;

describe("Just me files: row-level security", () => {
  it("documents: only the uploader can see, change or delete a Just me file", () => {
    expect(newestPolicy("Group members can view documents")).toMatch(OWNER_ONLY);
    const update = newestPolicy("Group members can update documents");
    expect(update.slice(0, update.indexOf("with check"))).toMatch(OWNER_ONLY);
    expect(update.slice(update.indexOf("with check"))).toMatch(OWNER_ONLY);
    expect(newestPolicy("Group members can delete documents")).toMatch(OWNER_ONLY);
  });

  it("documents: a housemate's change of a shared file goes through, a file added in someone else's name does not", () => {
    // Every change is an upsert, which the insert policy checks too.
    expect(newestPolicy("Group members can add documents")).toMatch(
      /uploaded_by = auth\.uid\(\)\s+or \(not private and public\.document_is_shared\(id, group_id, uploaded_by\)\)/,
    );
    const sql = readFileSync(path.join(dir, "20261223130000_synced_table_rules.sql"), "utf8");
    const fn = sql.slice(sql.indexOf("function public.document_is_shared"), sql.indexOf("$$;"));
    expect(fn).toMatch(/security definer\s+set search_path = public/);
    expect(fn).toMatch(/is_group_member\(p_group\) and exists/);
    expect(fn).toMatch(/not d\.private and d\.uploaded_by is not distinct from p_uploader/);
  });

  it("cost_documents: a Just me receipt is only for its uploader", () => {
    const policy = newestPolicy("Group members can manage cost documents");
    const owner = /not cost_documents\.private or cost_documents\.uploaded_by = auth\.uid\(\)/;
    expect(policy.slice(0, policy.indexOf("with check"))).toMatch(owner);
    expect(policy.slice(policy.indexOf("with check"))).toMatch(owner);
  });

  it("document_links: a link hides with someone's Just me file", () => {
    const policy = newestPolicy("Group members can manage document links");
    const using = policy.slice(policy.indexOf("using"), policy.indexOf("with check"));
    expect(using).toMatch(/^using \(\s*exists \(select 1 from documents d where d\.id = document_id\)\s*and \(/);
  });

  it("storage: the bucket rules refuse someone else's Just me file", () => {
    for (const name of [
      "Authenticated users can read documents",
      "Authenticated users can delete documents",
      "Authenticated users can read cost documents",
      "Authenticated users can delete cost documents",
    ]) {
      expect([name, newestPolicy(name)]).toEqual([name, expect.stringMatching(/not public\.storage_file_is_private_to_other\(bucket_id, name\)/)]);
    }
  });
});

describe("Just me files: what the database does on its own", () => {
  const sql = readFileSync(path.join(dir, "20261211150000_just_me_files.sql"), "utf8");

  it("never lets the app change who uploaded a file, and keeps a Just me file with its person on account deletion", () => {
    const fn = sql.slice(sql.indexOf("create or replace function public.file_uploader_stays"));
    expect(fn).toMatch(/if auth\.uid\(\) is not null then\s+raise exception/);
    expect(fn).toMatch(/if old\.private then\s+return null;/);
    expect(sql).toMatch(/create trigger documents_uploader_stays\s+before update of uploaded_by on documents/);
    expect(sql).toMatch(/create trigger cost_documents_uploader_stays\s+before update of uploaded_by on cost_documents/);
  });

  it("refuses Just me on a file someone else's receipt row or a shop also names", () => {
    const fn = sql.slice(sql.indexOf("create or replace function public.document_just_me_check"));
    expect(fn).toMatch(/c\.uploaded_by is distinct from new\.uploaded_by/);
    expect(fn).toMatch(/s\.receipt_path = new\.storage_path/);
    expect(sql).toMatch(/before insert or update of private on documents/);
  });

  it("makes a Just me document's older receipt rows and its reminder Just me on the server", () => {
    expect(sql).toMatch(/update cost_documents c set private = new\.private/);
    const fn = sql.slice(sql.indexOf("create or replace function public.document_reminder_just_me"));
    expect(fn).toMatch(/new\.private := true;\s+new\.assigned_to := doc\.uploaded_by;/);
    expect(sql).toMatch(/before insert or update on household_tasks/);
  });

  it("counts only rows of the file's own household in the storage rule, also after the household moved", () => {
    const moved = readFileSync(path.join(dir, "20261223120000_join_household_moves_everything.sql"), "utf8");
    const fn = moved.slice(moved.indexOf("create or replace function public.storage_file_is_private_to_other"));
    expect(fn).toMatch(/d\.group_id = storage_file_household\(p_name\)/);
    expect(fn).toMatch(/ci\.group_id = storage_file_household\(p_name\)/);
  });
});
