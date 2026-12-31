// Deleting an account must never take a shared household's things with it.
//
// The auth admin delete cascades through every column that references
// auth.users with `on delete cascade`. When someone leaves a household,
// household_hands_over() (in the migrations) names another member as the author
// of what they shared, so such a column is empty of them by then: it reads
// every table with a group_id from the catalog, except the tables in
// household_personal_tables(), whose rows (their comments, settings, tokens)
// are the person's own and go with them. A new cascading column fails here
// until someone lists it below as shared or as personal. Lives in apps/web
// because core can't use Node's fs.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** What a person shared: the household keeps it, under another member's name. */
const SHARED = [
  "agents.user_id",
  "apartments.user_id",
  "appointments.user_id",
  "checklist_items.user_id",
  "cost_documents.uploaded_by", // no group_id: handed over through its cost line
  "cost_items.created_by",
  "document_folders.created_by",
  "documents.uploaded_by",
  "groups.created_by",
  "saved_searches.created_by",
  "setup_items.created_by",
  "setup_stores.created_by",
];

const dir = path.join(__dirname, "../../../../supabase/migrations");

/** Rows that belong to the person, not the household: they go with the account. */
const PERSONAL = new Set([
  "apartment_comments.user_id",
  "apartment_preliminary_scores.user_id",
  "app_feedback.user_id",
  "comment_reads.user_id",
  "assistant_conversations.owner_id", // private chats only; household chats have no owner
  "assistant_member_limits.user_id",
  "assistant_memories.owner_id", // private notes only
  "assistant_notify_prefs.user_id",
  "assistant_reads.user_id",
  "assistant_telegram_codes.user_id",
  "assistant_telegram_links.user_id",
  "bank_accounts.user_id",
  "bank_feed_settings.user_id",
  "bank_transactions.user_id",
  "cook_sessions.user_id",
  "cost_item_comments.user_id",
  "device_push_tokens.user_id",
  "email_lookup_hits.user_id",
  "event_leave_notices.user_id",
  "google_calendar_connections.user_id",
  "google_calendar_events.user_id",
  "google_calendar_pushed_events.user_id",
  "group_invitations.invited_by",
  "group_invitations.invited_user_id",
  "group_members.user_id",
  "health_days.user_id",
  "health_workouts.user_id",
  "household_task_comments.user_id",
  "insurance_policy_comments.user_id",
  "morning_reminder_pushes.user_id",
  "morning_summary_pushes.user_id",
  "oauth_authorization_codes.user_id",
  "oauth_tokens.user_id",
  "personal_access_tokens.user_id",
  "push_subscriptions.user_id",
  "setup_item_comments.user_id",
  "up_bank_connections.user_id",
  "user_settings.user_id",
  "warranty_asset_comments.user_id",
  "wishlist_items.user_id", // a person's own wish list
  "user_call_counts.user_id",
]);

// Line comments first: a "--" comment can hold a "/*" (such as "api/calendar/*").
const strip = (sql: string) => sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
const DELETE_RULE = /on\s+delete\s+(cascade|set null|restrict|no action|set default)/i;

/** table.column -> its on-delete rule, for every column that references auth.users, after all migrations. */
function userColumns(files: { name: string; sql: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const { sql } of files) {
    for (const stmt of strip(sql).split(";")) {
      const dropped = /drop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?/i.exec(stmt);
      if (dropped) for (const key of [...out.keys()]) if (key.startsWith(`${dropped[1]}.`)) out.delete(key);
      const table =
        /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?\s*\(/i.exec(stmt)?.[1] ??
        /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?(\w+)"?/i.exec(stmt)?.[1];
      if (!table) continue;
      const refs = [
        ...stmt.matchAll(/"?(\w+)"?\s+uuid\b[^,]*?references\s+auth\.users\b[^,]*/gi),
        ...stmt.matchAll(/foreign\s+key\s*\(\s*"?(\w+)"?\s*\)\s*references\s+auth\.users\b[^,]*/gi),
      ];
      for (const m of refs) out.set(`${table}.${m[1]}`, DELETE_RULE.exec(m[0])?.[1]?.toLowerCase() ?? "no action");
    }
  }
  return out;
}

/** The body of a function as the newest migration that defines it has it. */
function newestFunction(files: { sql: string }[], name: string): string {
  const starts = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?${name}\\s*\\(`, "i");
  const sql = strip([...files].reverse().find((f) => starts.test(strip(f.sql)))?.sql ?? "");
  const from = sql.slice(sql.search(starts));
  return from.slice(0, from.indexOf("$$;"));
}

/** table.column pairs household_hands_over names another member in. */
function handedOver(files: { name: string; sql: string }[], columns: Map<string, string>): string[] {
  const grouped = new Set(
    files.flatMap(({ sql }) => [...strip(sql).matchAll(/(?:create\s+table\s+(?:if\s+not\s+exists\s+)?|alter\s+table\s+(?:if\s+exists\s+)?)(?:public\.)?"?(\w+)"?[^;]*?\bgroup_id"?\s+uuid\b/gi)].map((m) => m[1])),
  );
  const personal = new Set([...newestFunction(files, "household_personal_tables").matchAll(/'(\w+)'/g)].map((m) => m[1]));
  const staysBehind = new Set([...newestFunction(files, "household_table_rules").matchAll(/\('(\w+)',\s*false/g)].map((m) => m[1]));
  const found = [...columns]
    .filter(([, rule]) => rule !== "set null" && rule !== "set default")
    .map(([key]) => key)
    .filter((key) => {
      const table = key.split(".")[0];
      return grouped.has(table) && !personal.has(table) && !staysBehind.has(table);
    });
  for (const m of newestFunction(files, "household_hands_over").matchAll(/update\s+(\w+)\s+(?:\w+\s+)?set\s+(\w+)\s*=/gi)) found.push(`${m[1]}.${m[2]}`);
  return found.sort();
}

const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((name) => ({ name, sql: fs.readFileSync(path.join(dir, name), "utf8") }));

describe("account deletion", () => {
  const columns = userColumns(files);
  const handed = handedOver(files, columns);

  it("hands over exactly what the household shares, and nothing that is one person's own", () => {
    expect(columns.get("groups.created_by")).toBe("cascade");
    expect(handed, "a new table: list its column in SHARED, or name it in household_personal_tables() and in PERSONAL").toEqual(SHARED);
  });

  it("does so whenever someone leaves, and again for what they left behind earlier", () => {
    expect(newestFunction(files, "member_rows_stay")).toContain("perform household_hands_over(old.group_id, old.user_id)");
    expect(files.some((f) => /after delete on public\.group_members\s+for each row execute function public\.member_rows_stay\(\)/.test(f.sql))).toBe(true);
    const prepare = newestFunction(files, "prepare_account_deletion");
    expect(prepare).toContain("delete from group_members where user_id = p_user");
    expect(prepare).toContain("perform household_hands_over_left(p_user)");
  });

  it("hands over or names as personal every column an account delete would cascade or block", () => {
    const loose = [...columns]
      .filter(([, rule]) => rule === "cascade" || rule === "no action" || rule === "restrict")
      .map(([key]) => key)
      .filter((key) => !handed.includes(key) && !PERSONAL.has(key));
    expect(loose, "hand each over in household_hands_over(), or add it to PERSONAL here").toEqual([]);
  });

  it("keeps PERSONAL free of columns that are gone or handed over", () => {
    for (const key of PERSONAL) {
      expect(columns.has(key), `${key} no longer references auth.users`).toBe(true);
      expect(handed.includes(key), `${key} is handed over, so it is not personal`).toBe(false);
    }
  });
});
