// Changing household must never lose anybody's things.
//
// The database moves a home's rows with move_household(), which reads the
// tables from the catalog: every public table with a group_id moves unless
// household_table_rules() says otherwise. Before, two hand-written lists did
// this and every module added after them was deleted on a merge. These checks
// read the migrations and fail when that promise breaks:
//   - an exception that names a table that isn't there;
//   - a table that points at a household by another column than group_id,
//     which the catalog query can't see;
//   - a new unique rule per household on a table that moves: two homes can
//     then hold the same thing, so move_household() must say what happens;
//   - a "Just me" table whose owner the move doesn't know;
//   - a way into a household that goes round enter_household().
// household-move.contract.test.ts runs the moves on a real database.
import fs from "node:fs";
import path from "node:path";
import { TABLE_PRIVACY } from "@homeup/core";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "../../../..");
const dir = path.join(root, "supabase/migrations");
const strip = (sql: string) => sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
const migrations = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => strip(fs.readFileSync(path.join(dir, f), "utf8")));

/**
 * Unique rules per household on tables that move, each settled by name in
 * move_household(). Add one here only together with the lines that settle it.
 */
const SETTLED = [
  "assistant_conversations (group_id)", // the old shared chat becomes the person's own
  "assistant_conversations (group_id, helper)",
  "cost_items (group_id, bank_payee_key)", // both lines stay, the key stays with the new home's
  "cost_items (group_id, start_date)", // one grocery line per day, amounts added
  "grocery_aisles (group_id, name)",
  "grocery_item_library (group_id, item_name)",
  "grocery_sessions (group_id, session_date)", // one trip per day, totals added
  "setup_stores (group_id, name)",
];

/** The body of a function as the newest migration that defines it has it. */
function newestFunction(name: string): string {
  const starts = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?${name}\\s*\\(`, "i");
  const sql = migrations.filter((m) => starts.test(m)).at(-1);
  if (!sql) throw new Error(`no migration defines ${name}`);
  const from = sql.slice(sql.search(starts));
  return from.slice(0, from.indexOf("$$;") + 3);
}

interface Schema {
  /** Tables with a group_id column. */
  household: Set<string>;
  /** "table.column" for other columns that reference groups. */
  otherLinks: Set<string>;
  /** "table (group_id, ...)" for each unique rule per household. */
  unique: Set<string>;
}

/** What the migrations leave behind, as far as households are concerned. */
function schemaOf(files: string[]): Schema {
  const household = new Set<string>();
  const otherLinks = new Set<string>();
  const unique = new Map<string, string>();
  const rename = new Map<string, string>();
  const cols = (list: string) => list.split(",").map((c) => c.trim().replace(/"/g, "").split(/\s+/)[0]);
  const addUnique = (table: string, list: string[], name: string) => {
    if (list.includes("group_id")) unique.set(name, `${table} (${list.join(", ")})`);
  };
  for (const sql of files) {
    for (const stmt of sql.split(";")) {
      const moved = /alter\s+table\s+(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?\s+rename\s+to\s+"?(\w+)"?/i.exec(stmt);
      if (moved) rename.set(moved[1], moved[2]);
      const dropped = /drop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?/i.exec(stmt)?.[1];
      if (dropped) {
        household.delete(dropped);
        for (const [k, v] of unique) if (v.startsWith(`${dropped} (`)) unique.delete(k);
        for (const link of otherLinks) if (link.startsWith(`${dropped}.`)) otherLinks.delete(link);
      }
      const gone = /drop\s+(?:index|constraint)\s+(?:concurrently\s+)?(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?/gi;
      for (const m of stmt.matchAll(gone)) unique.delete(m[1]);

      const index = /create\s+unique\s+index\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?\s+on\s+(?:public\.)?"?(\w+)"?\s*(?:using\s+\w+\s*)?\(((?:[^()]|\([^()]*\))*)\)/i.exec(stmt);
      if (index) addUnique(index[2], cols(index[3]), index[1]);

      const table =
        /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?\s*\(/i.exec(stmt)?.[1] ??
        /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?(\w+)"?/i.exec(stmt)?.[1];
      if (!table) continue;
      if (/\bgroup_id"?\s+uuid\b/i.test(stmt)) household.add(table);
      for (const m of stmt.matchAll(/"?(\w+)"?\s+uuid\b[^,]*?references\s+(?:public\.)?"?groups"?\s*\(/gi)) {
        if (m[1].toLowerCase() !== "group_id") otherLinks.add(`${table}.${m[1]}`);
      }
      if (/\bgroup_id"?\s+uuid\b[^,]*\bprimary\s+key\b/i.test(stmt)) addUnique(table, ["group_id"], `${table}_pkey`);
      for (const m of stmt.matchAll(/(?:constraint\s+"?(\w+)"?\s+)?(primary\s+key|unique)\s*\(([^)]*)\)/gi)) {
        const list = cols(m[3]);
        addUnique(table, list, m[1] ?? (/^p/i.test(m[2]) ? `${table}_pkey` : `${table}_${list.join("_")}_key`));
      }
    }
  }
  const now = (table: string) => rename.get(table) ?? table;
  return {
    household: new Set([...household].map(now)),
    otherLinks,
    unique: new Set([...unique.values()].map((u) => u.replace(/^\w+/, now))),
  };
}

interface Rule {
  table: string;
  moves: boolean;
  owner: string | null;
}
const rules: Rule[] = [...newestFunction("household_table_rules").matchAll(/\('(\w+)',\s*(true|false),\s*(?:null|'(?:[^']|'')*'),\s*(null|'(\w+)')\)/g)].map((m) => ({
  table: m[1],
  moves: m[2] === "true",
  owner: m[4] ?? null,
}));
const staysBehind = new Set(rules.filter((r) => !r.moves).map((r) => r.table));
const schema = schemaOf(migrations);

/** The unique rules nobody has decided about. */
const unsettled = (s: Schema) => [...s.unique].filter((u) => !staysBehind.has(u.split(" ")[0]) && !SETTLED.includes(u));

describe("changing household moves every table", () => {
  it("reads the tables from the catalog, not from a list", () => {
    expect(schema.household.size).toBeGreaterThan(70);
    expect(newestFunction("household_tables")).toMatch(/from pg_class c\s+join pg_attribute g on g\.attrelid = c\.oid and g\.attname = 'group_id'/);
    expect(newestFunction("move_household")).toMatch(/for t in select \* from household_tables\(\) h where h\.moves loop\s+execute format\('update public\.%I set group_id/);
  });

  it("has exceptions only for tables that are there", () => {
    expect(rules.length).toBeGreaterThan(30);
    expect(rules.filter((r) => !schema.household.has(r.table)).map((r) => r.table)).toEqual([]);
  });

  it("leaves a file that an app is still sending behind, and never counts it", () => {
    expect(newestFunction("household_table_rules")).toMatch(/\('pending_uploads', false, null, null\)/);
  });

  it("finds every table that belongs to a household by its group_id", () => {
    expect([...schema.otherLinks]).toEqual([]);
  });

  it("settles every rule that lets a household hold one of something", () => {
    expect(unsettled(schema)).toEqual([]);
    expect(SETTLED.filter((u) => !schema.unique.has(u))).toEqual([]);
    const body = newestFunction("move_household");
    for (const table of new Set(SETTLED.map((u) => u.split(" ")[0]))) expect(body).toContain(table);
  });

  it("knows whose each Just me row is, as core privacy.ts does", () => {
    const own = Object.entries(TABLE_PRIVACY).flatMap(([table, rule]) => ((rule.kind === "private" || (rule.kind === "own" && rules.some((r) => r.table === table && r.owner))) && schema.household.has(table) ? [`${table}.${rule.owner}`] : []));
    const listed = rules.filter((r) => r.owner && r.table in TABLE_PRIVACY).map((r) => `${r.table}.${r.owner}`);
    expect(listed.sort()).toEqual(own.sort());
  });

  it("moves the rows that only their person ever sees along with that person", () => {
    const body = newestFunction("move_just_me");
    const left = Object.entries(TABLE_PRIVACY).flatMap(([table, rule]) =>
      rule.kind === "own" && schema.household.has(table) && !rules.some((r) => r.table === table && r.owner === rule.owner) && !body.includes(`update ${table} `) ? [table] : [],
    );
    // A cook under way belongs to a recipe, and that stays with its household.
    expect(left).toEqual(["cook_sessions"]);
  });

  it("would catch a new table's unique rule and a household link by another name", () => {
    const sample = schemaOf([
      "create table public.pets (id uuid primary key, group_id uuid not null references public.groups(id) on delete cascade, name text, unique (group_id, name));",
      "create table walks (id uuid, home_id uuid references groups(id));",
      "create unique index if not exists idx_pet_chip on pets (group_id, lower(chip)) where not deleted;",
    ]);
    expect(unsettled(sample)).toEqual(["pets (group_id, name)", "pets (group_id, lower(chip))"]);
    expect([...sample.otherLinks]).toEqual(["walks.home_id"]);
  });
});

describe("one way into a household", () => {
  it("every database way in goes through enter_household", () => {
    for (const fn of ["accept_invitation_merge", "accept_invitation_abandon"]) expect(newestFunction(fn)).toContain("accept_household_invitation(");
    for (const fn of ["accept_household_invitation", "join_household_by_invite"]) {
      expect(newestFunction(fn)).toContain("perform enter_household(");
      expect(newestFunction(fn)).not.toMatch(/delete from (public\.)?groups/);
    }
  });

  it("app code adds a member only to a home it has just made, or for an account it has just made", () => {
    const files = ["apps/web/src", "apps/mobile/src", "packages/core/src"].flatMap((base) =>
      (fs.readdirSync(path.join(root, base), { recursive: true }) as string[])
        .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes("node_modules"))
        .map((f) => path.posix.join(base, f.split(path.sep).join("/"))),
    );
    const adds = files.filter((f) => /from\(\s*["']group_members["']\s*\)\s*\.(insert|upsert)\(/.test(fs.readFileSync(path.join(root, f), "utf8")));
    expect(adds.sort()).toEqual(["apps/web/src/app/api/admin/users/route.ts", "packages/core/src/data/group-data.ts"]);
  });

  it("moves a home's things before it deletes the home, unless the person chose Start Fresh", () => {
    expect(newestFunction("enter_household")).toMatch(/if p_keep then\s+perform move_household\([^)]*\);\s+end if;\s+delete from groups/);
  });
});

describe("a file someone took along", () => {
  it("is for signed-in people only, in every storage rule that follows a moved file", () => {
    const rules = migrations.flatMap((m) => m.split(";")).filter((stmt) => /create policy[\s\S]*on storage\.objects/i.test(stmt) && stmt.includes("in_storage_file_household"));
    expect(rules).toHaveLength(7);
    for (const rule of rules) expect(rule).toMatch(/for \w+ to authenticated\s+using/);
  });

  it("can only change uploader when the database hands it on", () => {
    // Every table that is handed over gets the trigger; household-move.contract.test.ts checks each one.
    expect(newestFunction("household_author_stays")).toMatch(/if current_user not in \('anon', 'authenticated'\) then return new; end if;/);
    expect(migrations.join("\n")).toMatch(/for t in select \* from public\.household_authors\(\) loop\s+execute format\('create or replace trigger a_author_stays before %s of %I/);
    expect(newestFunction("file_uploader_stays")).toMatch(/if current_user in \('anon', 'authenticated'\) then\s+raise exception/);
  });
});
