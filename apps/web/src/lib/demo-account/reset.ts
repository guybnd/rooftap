import { appEnv, envRecord, setProcessTimeZone } from "@/lib/env";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ALL_MODULE_IDS, buildPlanToBuyCost, buildPlanToBuyTask, formatCents } from "@homeup/core";
import { dateIn, daysBetween, demoUuid, toDbValue, type Retime } from "./seed-rows";
import { demoPdf } from "./demo-pdf";
import { getR2Config, r2Exists, r2Key, r2UploadUrl } from "@/lib/r2-storage";

// The demo account (thread "Update website demo and add demo login", Dec
// 2026): a real household on this server that someone can sign in to for a
// live demo. It is the landing page's demo household (Ava, Noa and Mia,
// landing-static/demo/fixtures.ts), written into the database. Every date in
// the fixtures is relative to today, so a reset every night (api/demo/reset,
// a Vercel cron) puts the week back: to-dos due today, events this Saturday,
// a policy that renews in two weeks. Whatever someone changed in a demo is
// gone the next morning.
//
// Off unless DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD are set. The email
// signs in as Ava. Noa and Mia get plus addresses of it and random passwords.

export const DEMO_TIME_ZONE = "Australia/Melbourne";

/** Fixture people, the demo group and the modules a demo leaves off. */
const PEOPLE = [
  { fixtureId: "user-ava", name: "Ava", tag: null },
  { fixtureId: "user-noa", name: "Noa", tag: "noa" },
  { fixtureId: "user-mia", name: "Mia", tag: "mia" },
] as const;
const GROUP_FIXTURE_ID = "demo-home";
/** Needs a Google sign-in the demo does not have. */
const MODULES_OFF = new Set(["google-calendar"]);

export const DEMO_GROUP_ID = demoUuid(GROUP_FIXTURE_ID);
export const DEMO_USER_IDS = PEOPLE.map((p) => demoUuid(p.fixtureId));

export interface DemoConfig {
  email: string;
  password: string;
}

export function demoConfig(env: Record<string, string | undefined> = envRecord()): DemoConfig | null {
  const email = env.DEMO_ACCOUNT_EMAIL?.trim().toLowerCase();
  // Trimmed: a space pasted into the dashboard value made the public demo
  // password fail to sign in.
  const password = env.DEMO_ACCOUNT_PASSWORD?.trim();
  if (!email || !email.includes("@") || !password || password.length < 8) return null;
  return { email, password };
}

/** True for the demo household's people: account changes are off for them. */
export function isDemoUser(userId: string | null | undefined, env: Record<string, string | undefined> = envRecord()): boolean {
  return !!userId && !!demoConfig(env) && DEMO_USER_IDS.includes(userId);
}

function plusAddress(email: string, tag: string): string {
  const [local, domain] = email.split("@");
  return `${local.split("+")[0]}+${tag}@${domain}`;
}

type Fixtures = typeof import("../../../landing-static/demo/fixtures");

/**
 * Loads the fixtures with the household's zone as the process's local zone,
 * so at(0, "19:00") is 7 PM at home, and reads the day they were made.
 */
async function loadFixtures(): Promise<{ F: Fixtures; madeOn: string }> {
  const before = appEnv.TZ;
  setProcessTimeZone(DEMO_TIME_ZONE);
  try {
    const F = await import("../../../landing-static/demo/fixtures");
    return { F, madeOn: F.day(0) };
  } finally {
    setProcessTimeZone(before);
  }
}

type Row = Record<string, unknown>;

/** The tables the demo fills, in an order that mostly suits foreign keys (the writer retries the rest). */
function seedTables(F: Fixtures): [table: string, rows: Row[]][] {
  const pdf = (d: Row): Row => ({ ...d, mime_type: "application/pdf", filename: `${d.title as string}.pdf`, size_bytes: null });
  const documents = [...F.documents, F.jazzTicket, F.lasagnePhoto, F.fridgeReceipt].map((d) => pdf(d as unknown as Row));
  const links = [...F.documentLinks, F.jazzTicketLink, ...F.mapDocumentLinks].filter((l) => l.entity_type !== "grocery_session");
  const household = F.assistantConversations.find((c) => c.kind === "household")!;
  const authorIds: Record<string, string> = { Ava: "user-ava", Noa: "user-noa", Mia: "user-mia" };
  const thread = F.householdThread
    .filter((m) => !m.proposal || m.proposal.state === "confirmed")
    .map((m) => ({
      id: m.id,
      group_id: GROUP_FIXTURE_ID,
      conversation_id: household.id,
      role: m.role,
      content: m.content,
      channel: m.channel,
      user_id: m.author ? authorIds[m.author] ?? null : null,
      created_at: m.created_at,
      proposal: m.proposal ? { items: m.proposal.items } : null,
      proposal_state: m.proposal?.state ?? null,
    }));
  const lastMessage = thread.at(-1)?.created_at ?? household.last_active_at;

  // Plan to buy on the robot vacuum: its "Buy it" to-do (shopper.tasks) and
  // its planned Purchase (shopper.costs), as the button makes them.
  const vacuum = F.shopperWants.find((w) => w.id === "w-vacuum")!;
  const vacuumOffer = F.shopperOffers.find((o) => o.id === "o-vac-jb")!;
  const planTask = { ...buildPlanToBuyTask({ id: "t-buy-vacuum", want: vacuum, offer: vacuumOffer, priceLabel: formatCents(vacuumOffer.price_cents) }), assigned_to: "user-ava", created_by: "user-ava" };
  const planCost = { ...buildPlanToBuyCost({ id: "c-buy-vacuum", want: vacuum, offer: vacuumOffer }), created_by: "user-ava" };

  return [
    // The policy's renewal reminder (insurance.reminders) stands in for the line's contract reminder.
    ["cost_items", [...F.costItems.map((c) => (c.id === "c-insurance" ? { ...c, end_date: null } : c)), F.giftCost, planCost] as unknown as Row[]],
    ["document_folders", [F.ticketsFolder] as unknown as Row[]],
    ["documents", documents],
    ["document_links", links as unknown as Row[]],
    ["checklists", F.checklists as unknown as Row[]],
    ["checklist_task_items", F.checklistItems as unknown as Row[]],
    // Bin night shows "Bins out" from the bins module, and the policy's renewal reminder covers the
    // insurance contract, so those plain to-dos would say it twice.
    ["household_tasks", [...F.tasks.filter((t) => t.id !== "t-bins" && t.id !== "t-insurance"), planTask] as unknown as Row[]],
    ["reward_schemes", F.rewardSchemes as unknown as Row[]],
    ["reward_partners", F.rewardPartners as unknown as Row[]],
    ["reward_perks", F.rewardPerks as unknown as Row[]],
    ["loyalty_cards", F.loyaltyCards as unknown as Row[]],
    ["recipes", F.recipes as unknown as Row[]],
    ["recipe_ingredients", F.recipeIngredients as unknown as Row[]],
    ["grocery_items", F.groceries as unknown as Row[]],
    ["events", F.events as unknown as Row[]],
    ["shopper_searches", [F.scoutSearch] as unknown as Row[]],
    ["shopper_wants", F.shopperWants as unknown as Row[]],
    ["shopper_offers", F.shopperOffers as unknown as Row[]],
    ["shopper_price_snapshots", F.shopperSnapshots as unknown as Row[]],
    ["apartments", F.apartments as unknown as Row[]],
    ["appointments", F.appointments as unknown as Row[]],
    ["checklist_items", F.searchChecklist as unknown as Row[]],
    ["setup_items", F.setupItems as unknown as Row[]],
    ["occasions", F.occasions as unknown as Row[]],
    ["gift_ideas", F.giftIdeas as unknown as Row[]],
    ["wishlist_items", F.wishlistItems as unknown as Row[]],
    ["meal_plan_entries", F.mealPlan as unknown as Row[]],
    ["bin_streams", F.binStreams as unknown as Row[]],
    ["bin_plans", F.binPlans as unknown as Row[]],
    ["care_jobs", F.careJobs as unknown as Row[]],
    ["insurance_policies", F.insurancePolicies as unknown as Row[]],
    ["assistant_conversations", [{ ...household, group_id: GROUP_FIXTURE_ID, owner_id: null, last_active_at: lastMessage, deleted: false }] as unknown as Row[]],
    ["assistant_messages", thread],
  ];
}

export interface ResetReport {
  ok: boolean;
  groupId: string;
  rows: Record<string, number>;
  dropped: Record<string, string[]>;
  errors: string[];
}

const MISSING_COLUMN = /Could not find the '([^']+)' column/;

/**
 * Writes rows, dropping any column this server's schema lacks (the fixtures
 * follow the app's types, which carry a few computed fields). Returns the
 * error of the last try, or null.
 */
async function upsertRows(admin: SupabaseClient, table: string, rows: Row[], onConflict: string, dropped: string[]): Promise<string | null> {
  let current = rows;
  for (let i = 0; i < 20; i++) {
    const { error } = await admin.from(table).upsert(current, { onConflict });
    if (!error) return null;
    const missing = error.message.match(MISSING_COLUMN)?.[1];
    if (!missing) return `${table}: ${error.message}`;
    dropped.push(missing);
    current = current.map((row) => {
      const copy = { ...row };
      delete copy[missing];
      return copy;
    });
  }
  return `${table}: too many unknown columns`;
}

/**
 * Tables with a unique key besides id. Soft-deleted rows still hold the key,
 * and the seeded rows move it too: a snapshot's id names "days ago" while its
 * key holds the date, so each day every seeded snapshot takes the date its
 * neighbour held yesterday, and Postgres checks the key row by row during the
 * upsert. These tables lose all of the demo household's rows, seeded ones too,
 * before the seed writes them again.
 */
export const HARD_CLEAR_TABLES = new Set(["shopper_price_snapshots"]);

/** Puts every row the demo household does not seed out of sight: soft delete where the table has it, else delete (HARD_CLEAR_TABLES: every row). */
export async function clearOthers(admin: SupabaseClient, table: string, keep: string[]): Promise<string | null> {
  if (HARD_CLEAR_TABLES.has(table)) {
    const hard = await admin.from(table).delete().eq("group_id", DEMO_GROUP_ID);
    return hard.error ? `${table}: ${hard.error.message}` : null;
  }
  const kept = new Set(keep);
  const { data, error } = await admin.from(table).select("id").eq("group_id", DEMO_GROUP_ID).limit(5000);
  if (error) return /group_id/.test(error.message) ? null : `${table}: ${error.message}`;
  const others = (data as { id: string }[]).map((r) => r.id).filter((id) => !kept.has(id));
  for (let i = 0; i < others.length; i += 100) {
    const chunk = others.slice(i, i + 100);
    const soft = await admin.from(table).update({ deleted: true }).in("id", chunk).eq("deleted", false);
    if (!soft.error) continue;
    if (!/deleted/.test(soft.error.message)) return `${table}: ${soft.error.message}`;
    const hard = await admin.from(table).delete().in("id", chunk);
    if (hard.error) return `${table}: ${hard.error.message}`;
  }
  return null;
}

/** The fingerprint of a password, kept in app_metadata so a reset can tell whether it changed. */
export function passwordMark(password: string): string {
  return createHash("sha256").update(`rooftap-demo:${password}`).digest("hex").slice(0, 32);
}

/**
 * Which fields a nightly reset writes for a demo person. Setting a password
 * signs that person out everywhere (Supabase Auth revokes their sessions), so
 * an existing person gets a new password only when the configured one
 * changed. Noa and Mia (random passwords) keep theirs once made.
 */
export function personUpdate(
  existing: { app_metadata?: Record<string, unknown> } | null,
  email: string,
  password: string | null,
  name: string,
): Record<string, unknown> {
  const attrs: Record<string, unknown> = { email, email_confirm: true, user_metadata: { full_name: name, name } };
  if (!existing) return { ...attrs, password: password ?? randomBytes(24).toString("base64url"), app_metadata: password ? { demo_password: passwordMark(password) } : {} };
  if (!password) return attrs;
  const mark = passwordMark(password);
  const stored = existing.app_metadata?.demo_password;
  if (stored === mark) return attrs;
  // No mark yet: an account from before marks existed already has this
  // password, so record it without signing anyone out.
  const app_metadata = { ...existing.app_metadata, demo_password: mark };
  return stored === undefined ? { ...attrs, app_metadata } : { ...attrs, password, app_metadata };
}

/**
 * False only when Supabase Auth refuses the configured password: a visitor
 * signed in to the public demo changed it. An outage or a missing key
 * counts as "works", so a reset never signs people out by mistake.
 */
export async function demoPasswordWorks(email: string, password: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const url = appEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = appEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return true;
  try {
    const res = await fetchImpl(`${url.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok || (res.status !== 400 && res.status !== 401)) return true;
    // Only a wrong password counts: a captcha or a ban also answers 400.
    const body = (await res.json().catch(() => null)) as { error_code?: string; error?: string } | null;
    return !(body?.error_code === "invalid_credentials" || body?.error === "invalid_grant");
  } catch {
    return true;
  }
}

/** password null: a person nobody signs in as, given a random password once. */
async function ensurePerson(admin: SupabaseClient, id: string, email: string, password: string | null, name: string): Promise<string | null> {
  const existing = (await admin.auth.admin.getUserById(id)).data?.user ?? null;
  const attrs = personUpdate(existing, email, password, name);
  // The demo login is public, so anyone signed in can change its password.
  // Put the configured one back when it no longer works.
  if (existing && password && !("password" in attrs) && !(await demoPasswordWorks(email, password))) attrs.password = password;
  const { error } = existing ? await admin.auth.admin.updateUserById(id, attrs) : await admin.auth.admin.createUser({ id, ...attrs });
  return error ? `${name}: ${error.message}` : null;
}

/** Puts a small PDF at each demo document's path, once. */
async function ensureFiles(admin: SupabaseClient, docs: Row[]): Promise<string[]> {
  const errors: string[] = [];
  const r2 = getR2Config();
  for (const d of docs) {
    const path = d.storage_path as string;
    const bytes = demoPdf(d.title as string);
    try {
      if (r2) {
        const key = r2Key("documents", path);
        if (await r2Exists(r2, key)) continue;
        const res = await fetch(r2UploadUrl(r2, key, "application/pdf", bytes.byteLength, 60), {
          method: "PUT",
          headers: { "content-type": "application/pdf", "content-length": String(bytes.byteLength) },
          body: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) errors.push(`file ${path}: ${res.status}`);
      } else {
        const { error } = await admin.storage.from("documents").upload(path, bytes, { contentType: "application/pdf", upsert: true });
        if (error) errors.push(`file ${path}: ${error.message}`);
      }
    } catch (e) {
      errors.push(`file ${path}: ${(e as Error).message}`);
    }
  }
  return errors;
}

/** Wipes and seeds the demo household so it reads as today. Safe to run any number of times. */
export async function resetDemoHousehold(admin: SupabaseClient, config: DemoConfig, now = new Date()): Promise<ResetReport> {
  const { F, madeOn } = await loadFixtures();
  const retime: Retime = { days: daysBetween(madeOn, dateIn(DEMO_TIME_ZONE, now)) };
  const tables = seedTables(F);

  const ids = new Set<string>([GROUP_FIXTURE_ID, ...PEOPLE.map((p) => p.fixtureId), F.userSettings.id]);
  for (const [, rows] of tables) for (const r of rows) if (typeof r.id === "string") ids.add(r.id);
  const toDb = (row: unknown) => toDbValue(row, ids, retime) as Row;

  const report: ResetReport = { ok: false, groupId: DEMO_GROUP_ID, rows: {}, dropped: {}, errors: [] };

  // People. A new account gets a "My Group" from the sign-up trigger; the demo people only belong to the demo home.
  for (const p of PEOPLE) {
    const email = p.tag ? plusAddress(config.email, p.tag) : config.email;
    const password = p.tag ? null : config.password;
    const err = await ensurePerson(admin, demoUuid(p.fixtureId), email, password, p.name);
    if (err) report.errors.push(err);
  }
  if (report.errors.length) return report;
  await admin.from("groups").delete().in("created_by", DEMO_USER_IDS).neq("id", DEMO_GROUP_ID);

  // The home, its people and its tiles.
  const group = toDb({ ...F.group, chosen_apartment_id: null });
  const steps: [string, Row[], string][] = [
    ["groups", [group], "id"],
    ["group_members", F.groupMembers.map(toDb), "group_id,user_id"],
    ["group_modules", ALL_MODULE_IDS.map((m) => ({ group_id: DEMO_GROUP_ID, module_id: m, enabled: !MODULES_OFF.has(m), updated_by: null })), "group_id,module_id"],
    // Unset settings keep the column's default (some columns are not null).
    ["user_settings", [Object.fromEntries(Object.entries(toDb({ ...F.userSettings, timezone: DEMO_TIME_ZONE })).filter(([, v]) => v !== null))], "user_id"],
  ];
  for (const [table, rows, onConflict] of steps) {
    const dropped: string[] = [];
    const err = await upsertRows(admin, table, rows, onConflict, dropped);
    if (dropped.length) report.dropped[table] = dropped;
    if (err) report.errors.push(err);
  }
  await admin.from("group_members").delete().eq("group_id", DEMO_GROUP_ID).not("user_id", "in", `(${DEMO_USER_IDS.join(",")})`);

  // First out of sight: yesterday's changes, and rows that database triggers
  // made from seeded rows (renewal and care reminders, insurance Costs
  // lines). Writing the seed makes those triggers run again from today's data.
  for (const [table, rows] of tables) {
    const err = await clearOthers(admin, table, rows.map((r) => demoUuid(r.id as string)));
    if (err) report.errors.push(err);
  }

  // Everything else. A row whose foreign key points at a later table fails the
  // first pass and goes again once the rest is in.
  let pending = tables.map(([table, rows]) => [table, rows.map(toDb)] as const);
  for (let pass = 0; pass < 3 && pending.length; pass++) {
    const failed: typeof pending = [];
    const passErrors: string[] = [];
    for (const [table, rows] of pending) {
      const dropped = report.dropped[table] ?? [];
      const err = rows.length ? await upsertRows(admin, table, rows, "id", dropped) : null;
      if (dropped.length) report.dropped[table] = [...new Set(dropped)];
      if (err) {
        failed.push([table, rows]);
        passErrors.push(err);
      } else report.rows[table] = rows.length;
    }
    pending = failed;
    if (pass === 2 || !failed.length) report.errors.push(...passErrors);
  }

  // Soft-deleted rows stay a week, so a phone that was offline still syncs the delete.
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  for (const [table] of tables) {
    await admin.from(table).delete().eq("group_id", DEMO_GROUP_ID).eq("deleted", true).lt("updated_at", weekAgo);
  }

  const docs = tables.find(([t]) => t === "documents")![1].map(toDb);
  report.errors.push(...(await ensureFiles(admin, docs)));

  report.ok = report.errors.length === 0;
  return report;
}
