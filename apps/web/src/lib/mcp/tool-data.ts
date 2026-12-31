import type { createAdminClient } from "@/lib/supabase/admin";
import { assigneePatch, canSee as canSeeRow, READ_PAGE_ROWS, TABLE_PRIVACY, type PrivacyRule } from "@homeup/core";

// The privacy layer for the Assistant's household tools.
//
// Tool handlers run with the admin client, which skips row-level security.
// So every read and write of household data goes through toolData() instead
// of admin.from(): it scopes each query to the caller's household, leaves out
// deleted rows, and applies the table's privacy rule from TOOL_TABLES, the
// same rule the database applies to the person in the app. A handler cannot
// name a table that has no rule (the type is keyof TOOL_TABLES), and
// tool-data.test.ts fails a tool file that calls admin.from() itself.
//
// The household's shared chat (and a shared device) is read by everyone, so
// there a "Just me" row is left out even for its owner, and a row kept from
// anyone is left out for everyone.

type Admin = ReturnType<typeof createAdminClient>;
type Row = Record<string, unknown>;

// The rules themselves live in core privacy.ts (HOUP-868): one place for the
// app, the server and these tools.
export type { PrivacyRule };

/**
 * Every table a tool reads or writes, with its privacy rule. `soft: false`
 * marks a table with no `deleted` column. A new table gets its line here,
 * with the rule its RLS policy has.
 */
export const TOOL_TABLES = {
  apartments: { rule: TABLE_PRIVACY.apartments },
  appointments: { rule: TABLE_PRIVACY.appointments },
  bin_changes: { rule: TABLE_PRIVACY.bin_changes },
  bin_plans: { rule: TABLE_PRIVACY.bin_plans },
  bin_streams: { rule: TABLE_PRIVACY.bin_streams },
  care_jobs: { rule: TABLE_PRIVACY.care_jobs },
  checklist_task_items: { rule: TABLE_PRIVACY.checklist_task_items },
  checklist_template_items: { rule: TABLE_PRIVACY.checklist_template_items },
  checklist_templates: { rule: TABLE_PRIVACY.checklist_templates },
  checklists: { rule: TABLE_PRIVACY.checklists },
  cook_sessions: { rule: TABLE_PRIVACY.cook_sessions },
  cost_items: { rule: TABLE_PRIVACY.cost_items },
  document_folders: { rule: TABLE_PRIVACY.document_folders, soft: false },
  document_links: { rule: TABLE_PRIVACY.document_links, soft: false },
  // HOUP-851: a "Just me" file is only for the person who uploaded it.
  documents: { rule: TABLE_PRIVACY.documents },
  events: { rule: TABLE_PRIVACY.events },
  gift_ideas: { rule: TABLE_PRIVACY.gift_ideas },
  grocery_items: { rule: TABLE_PRIVACY.grocery_items },
  household_tasks: { rule: TABLE_PRIVACY.household_tasks },
  /** An update is for whoever sees its to-do: tools read it only for a to-do db already let through (item-updates.ts). */
  household_task_comments: { rule: TABLE_PRIVACY.household_task_comments, soft: false },
  ingredient_aliases: { rule: TABLE_PRIVACY.ingredient_aliases },
  loyalty_cards: { rule: TABLE_PRIVACY.loyalty_cards },
  meal_plan_entries: { rule: TABLE_PRIVACY.meal_plan_entries },
  occasions: { rule: TABLE_PRIVACY.occasions },
  recipe_ingredients: { rule: TABLE_PRIVACY.recipe_ingredients },
  recipe_staples: { rule: TABLE_PRIVACY.recipe_staples },
  recipes: { rule: TABLE_PRIVACY.recipes },
  reward_partners: { rule: TABLE_PRIVACY.reward_partners },
  reward_perks: { rule: TABLE_PRIVACY.reward_perks },
  reward_schemes: { rule: TABLE_PRIVACY.reward_schemes },
  setup_items: { rule: TABLE_PRIVACY.setup_items },
  shopper_searches: { rule: TABLE_PRIVACY.shopper_searches },
  shopper_wants: { rule: TABLE_PRIVACY.shopper_wants },
  wishlist_items: { rule: TABLE_PRIVACY.wishlist_items },
  insurance_policies: { rule: TABLE_PRIVACY.insurance_policies },
  /** An update is for whoever sees its policy: tools read it only for a policy db already let through (item-updates.ts). */
  insurance_policy_comments: { rule: TABLE_PRIVACY.insurance_policy_comments, soft: false },
  contacts: { rule: TABLE_PRIVACY.contacts },
  contact_links: { rule: TABLE_PRIVACY.contact_links },
  places: { rule: TABLE_PRIVACY.places },
  // A link shows only when its item does (the item's own rule, as in RLS):
  // places tools name an item only after reading it through db (visible() in places-tools.ts).
  asset_links: { rule: TABLE_PRIVACY.asset_links },
  place_rent_months: { rule: TABLE_PRIVACY.place_rent_months },
  cars: { rule: TABLE_PRIVACY.cars },
  health_checks: { rule: TABLE_PRIVACY.health_checks },
  // new-module:tool-table (scripts/new-module.mjs adds above this line)
} satisfies Record<string, { rule: PrivacyRule; soft?: false }>;

export type ToolTable = keyof typeof TOOL_TABLES;

/** The person a tool answers, in their household. */
export interface Viewer {
  userId: string;
  groupId: string;
  /** The household's shared chat or a shared device: everyone reads the answer. */
  shared: boolean;
}

function ruleOf(table: ToolTable): PrivacyRule {
  return TOOL_TABLES[table].rule;
}

function isSoft(table: ToolTable): boolean {
  return !("soft" in TOOL_TABLES[table]);
}

/** Whether this person may see (and so change) a row of the table (core canSee). */
export function canSee(table: ToolTable, item: object, viewer: Viewer): boolean {
  return canSeeRow(table, item, viewer);
}

/** The columns a rule needs, added to a narrow select so the check can run. */
function ruleColumns(table: ToolTable): string[] {
  const rule = ruleOf(table);
  if (rule.kind === "private") return ["private", rule.owner, ...(rule.shared ? [rule.shared] : [])];
  if (rule.kind === "kept") return ["hidden_from"];
  if (rule.kind === "own") return [rule.owner];
  return [];
}

// The query builder's own types depend on the table name, which is a union
// here, so the layer talks to it through this small shape instead.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Query = any;
/* eslint-enable @typescript-eslint/no-explicit-any */
type Result = { data: unknown; error: { message: string } | null };

/**
 * Adds the rule to a write as filters, so a write can't reach a row the person
 * can't see. `owned`: a delete, which a private row shared with someone keeps
 * for the person who added it.
 */
function guardWrite(q: Query, table: ToolTable, viewer: Viewer, owned = false): Query {
  const rule = ruleOf(table);
  if (rule.kind === "private") {
    if (viewer.shared) return q.eq("private", false);
    const shared = rule.shared && !owned ? `,${rule.shared}.cs.{${viewer.userId}}` : "";
    return q.or(`private.eq.false,${rule.owner}.eq.${viewer.userId}${shared}`);
  }
  if (rule.kind === "kept") {
    return viewer.shared ? q.eq("hidden_from", "{}") : q.not("hidden_from", "cs", `{${viewer.userId}}`);
  }
  if (rule.kind === "own") return q.eq(rule.owner, viewer.userId);
  return q;
}

/** A private row can only ever be the writer's own, as the database's WITH CHECK says to a person in the app. */
function checkOwn(table: ToolTable, row: Row, viewer: Viewer): void {
  const rule = ruleOf(table);
  if (rule.kind !== "private" || !row.private || row[rule.owner] === viewer.userId) return;
  throw new Error(
    rule.owner === "assigned_to"
      ? "A Just me item is only for one person, so it can't be for someone else."
      : "Only the person who added it can make it Just me.",
  );
}

/** Someone a private row is shared with may change it, but not this. */
const OWNER_SAYS = "Only the person who added it can delete it or say who sees it.";

function check(res: Result): void {
  if (res.error) throw new Error(res.error.message);
}

export type ToolData = ReturnType<typeof toolData>;

/** Household data as this person may see it. Every method throws on a database error. */
export function toolData(admin: Admin, viewer: Viewer) {
  const from = (table: string): Query => (admin as Query).from(table);

  async function rows<T>(table: ToolTable, where?: (q: Query) => Query, columns = "*"): Promise<T[]> {
    const select = columns === "*" ? "*" : [...new Set([...columns.split(",").map((c) => c.trim()), ...ruleColumns(table)])].join(", ");
    const query = () => {
      let q = from(table).select(select).eq("group_id", viewer.groupId);
      if (isSoft(table)) q = q.eq("deleted", false);
      if (where) q = where(q);
      // After the caller's own order, so the pages below never share or skip a tied row.
      return q.order("id");
    };
    const found: Row[] = [];
    for (;;) {
      // The API answers with at most READ_PAGE_ROWS rows; a full answer means there may be more.
      // eslint-disable-next-line no-await-in-loop
      const res = (await (found.length ? query().range(found.length, found.length + READ_PAGE_ROWS - 1) : query())) as Result;
      check(res);
      const page = (res.data ?? []) as Row[];
      found.push(...page);
      if (page.length < READ_PAGE_ROWS) break;
    }
    return found.filter((r) => canSee(table, r, viewer)) as T[];
  }

  /**
   * A change to who sees rows (private, or a private row's owner), as the
   * database would hold a person to it. "Just me" on an item kept by its
   * assignee makes it the writer's (core privateTogglePatch); on one kept by
   * who added it, only that person may.
   */
  async function ownPatch(table: ToolTable, ids: string[], patch: object): Promise<object> {
    const rule = ruleOf(table);
    if (rule.kind !== "private" || !("private" in patch || rule.owner in patch || (rule.shared && (rule.shared in patch || "deleted" in patch)))) return patch;
    const mine =
      (patch as Row).private === true && rule.owner === "assigned_to" && !("assigned_to" in patch)
        ? { ...patch, ...assigneePatch([viewer.userId], table === "household_tasks") }
        : patch;
    for (const r of await rows<Row>(table, (q) => q.in("id", ids))) {
      if (rule.shared && r[rule.owner] !== viewer.userId) {
        const change = patch as Row;
        const says = ["private", rule.owner, rule.shared].some((k) => k in change && JSON.stringify(change[k]) !== JSON.stringify(r[k]));
        if (says || (change.deleted && r.private)) throw new Error(OWNER_SAYS);
        continue;
      }
      checkOwn(table, { ...r, ...mine }, viewer);
    }
    return mine;
  }

  return {
    viewer,

    /**
     * The household's live rows of a table this person may see. `where`
     * narrows the query with more filters (eq, in, gte, order, limit...).
     */
    rows,

    /** One row by id, or null when it is missing, deleted or not for this person. */
    async row<T>(table: ToolTable, id: string): Promise<T | null> {
      return (await rows<T>(table, (q) => q.eq("id", id)))[0] ?? null;
    },

    /**
     * The rows whose text column reads exactly this, whatever the case. The
     * database reads *, % and _ as wildcards, so the match is made here.
     */
    async named<T>(table: ToolTable, column: string, text: string): Promise<T[]> {
      const wanted = text.trim().toLowerCase();
      const near = await rows<Row>(table, (q) => q.ilike(column, text.trim().replace(/[\\%*]/g, "_")));
      return near.filter((r) => String(r[column] ?? "").trim().toLowerCase() === wanted) as T[];
    },

    /** Adds rows to the household (group_id is always this household). */
    async insert(table: ToolTable, row: object | object[]): Promise<void> {
      const list = (Array.isArray(row) ? row : [row]).map((r) => ({ ...r, group_id: viewer.groupId }));
      if (list.length === 0) return;
      for (const r of list) checkOwn(table, r, viewer);
      check((await from(table).insert(Array.isArray(row) ? list : list[0])) as Result);
    },

    /** Changes rows by id. Rows of another household, or not for this person, are left alone. */
    async update(table: ToolTable, ids: string | readonly string[], patch: object): Promise<void> {
      const list = typeof ids === "string" ? [ids] : [...ids];
      if (list.length === 0) return;
      const own = await ownPatch(table, list, patch);
      const q = from(table).update(own).eq("group_id", viewer.groupId).in("id", list);
      check((await guardWrite(q, table, viewer)) as Result);
    },

    /**
     * Writes whole rows by id: adds each one, or puts it back over the deleted
     * row that has its id. For rows whose id is worked out from another row's.
     */
    async put(table: ToolTable, list: readonly { id: string }[]): Promise<void> {
      const rule = ruleOf(table);
      for (const item of list) {
        // A whole row says who sees it too.
        if (rule.kind === "private" && rule.shared) await ownPatch(table, [item.id], item);
        // The database stamps the times.
        const row: Row = { ...item, group_id: viewer.groupId };
        delete row.created_at;
        delete row.updated_at;
        const q = from(table).update(row).eq("group_id", viewer.groupId).eq("id", item.id);
        check((await guardWrite(q, table, viewer)) as Result);
        if ((await rows(table, (r) => r.eq("id", item.id))).length === 0) check((await from(table).insert(row)) as Result);
      }
    },

    /** Soft-deletes rows by id, under the same rule as update. */
    async remove(table: ToolTable, ids: string | readonly string[]): Promise<void> {
      const list = typeof ids === "string" ? [ids] : [...ids];
      if (list.length === 0) return;
      await ownPatch(table, list, { deleted: true });
      const q = from(table).update({ deleted: true }).eq("group_id", viewer.groupId).in("id", list);
      check((await guardWrite(q, table, viewer, true)) as Result);
    },

    /** Deletes rows by id from a table with no `deleted` column (a link), under the same rule as update. */
    async purge(table: ToolTable, ids: string | readonly string[]): Promise<void> {
      if (isSoft(table)) throw new Error(`${table} keeps deleted rows: use remove`);
      const list = typeof ids === "string" ? [ids] : [...ids];
      if (list.length === 0) return;
      const q = from(table).delete().eq("group_id", viewer.groupId).in("id", list);
      check((await guardWrite(q, table, viewer)) as Result);
    },

    /** The household's own row (name, region, currency...). */
    async group<T = Row>(columns = "*"): Promise<T | null> {
      const res = (await from("groups").select(columns).eq("id", viewer.groupId).maybeSingle()) as Result;
      check(res);
      return (res.data as T | null) ?? null;
    },

    /** The household's members' user ids. */
    async memberIds(): Promise<string[]> {
      const res = (await from("group_members").select("user_id").eq("group_id", viewer.groupId)) as Result;
      check(res);
      return ((res.data ?? []) as { user_id: string }[]).map((m) => m.user_id);
    },
  };
}
