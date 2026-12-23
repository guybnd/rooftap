import { findMember, localDateTime, itemReaders, waitingDays, waitingRowValue, type CommentItemPrivacy, type Contact, type WaitingFields } from "@homeup/core";
import { z } from "zod";
import type { ToolData } from "../tool-data";

// Updates and Waiting on (HOUP-837) for the tools that list to-dos and
// policies. Callers pass only items `db` already let through, so an update
// or a Waiting on note is shown only to people who can see its item. A
// "Just me" contact is named only to its owner (db applies the contacts rule).

export const UPDATE_TABLES = {
  household_task: { table: "household_task_comments", fk: "household_task_id" },
  insurance_policy: { table: "insurance_policy_comments", fk: "insurance_policy_id" },
} as const;
export type UpdateKind = keyof typeof UPDATE_TABLES;

export interface ItemUpdate {
  text: string;
  by: string;
  date: string;
}

interface CommentRow {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  household_task_id?: string;
  insurance_policy_id?: string;
}

/** The newest `limit` updates of each item, newest first, dated in the reader's time zone. Items with none are left out. */
export async function latestUpdates(
  db: ToolData,
  kind: UpdateKind,
  ids: readonly string[],
  nameOf: (userId: string) => string,
  timeZone: string,
  limit = 3,
): Promise<Map<string, ItemUpdate[]>> {
  const out = new Map<string, ItemUpdate[]>();
  if (ids.length === 0) return out;
  const { table, fk } = UPDATE_TABLES[kind];
  const rows = await db.rows<CommentRow>(table, (q) => q.in(fk, [...ids]).order("created_at", { ascending: false }));
  for (const r of rows) {
    const id = r[fk] as string;
    const list = out.get(id) ?? [];
    if (list.length >= limit) continue;
    list.push({ text: r.content, by: nameOf(r.user_id), date: localDateTime(r.created_at, timeZone).date });
    out.set(id, list);
  }
  return out;
}

/** Each waiting item's note: { who: "Mira, broker", since, days }. Contacts the person can't see read "Someone". */
export async function waitingNotes(
  db: ToolData,
  items: readonly (WaitingFields & { id: string })[],
  contactsOn: boolean,
  timeZone: string,
): Promise<Map<string, { who: string; since: string; days: number }>> {
  const out = new Map<string, { who: string; since: string; days: number }>();
  const waiting = items.filter((i) => i.waiting_since);
  if (waiting.length === 0) return out;
  const ids = [...new Set(waiting.map((i) => i.waiting_on_contact_id).filter((x): x is string => !!x))];
  const contacts = contactsOn && ids.length ? await db.rows<Contact>("contacts", (q) => q.in("id", ids)) : [];
  const byId = new Map(contacts.map((c) => [c.id, c]));
  for (const i of waiting) {
    const c = i.waiting_on_contact_id ? byId.get(i.waiting_on_contact_id) : null;
    const value = waitingRowValue(i, c ?? null) ?? "";
    out.set(i.id, { who: value.split(" · ")[0], since: localDateTime(i.waiting_since!, timeZone).date, days: waitingDays(i.waiting_since!) });
  }
  return out;
}

/**
 * The Waiting on patch for an update tool: `waiting_on` is a typed name, or a
 * contact's name or id when the contact is one this person can see (and,
 * for a "Just me" contact, only on their own private item); null ends the wait.
 */
export async function waitingInput(
  db: ToolData,
  item: WaitingFields & { private?: boolean | null },
  owner: string | null | undefined,
  waitingOn: string | null,
  contactsOn: boolean,
): Promise<{ patch: Required<WaitingFields> } | { error: string }> {
  if (waitingOn === null) return { patch: { waiting_on_contact_id: null, waiting_on_name: null, waiting_since: null } };
  const wanted = waitingOn.trim();
  if (!wanted) return { error: "waiting_on is empty: pass a name, or null to stop waiting." };
  const since = item.waiting_since ?? new Date().toISOString();
  if (contactsOn) {
    const contacts = await db.rows<Contact>("contacts");
    const lower = wanted.toLowerCase();
    const hit = contacts.find((c) => c.id === wanted) ?? contacts.find((c) => c.name.trim().toLowerCase() === lower);
    if (hit) {
      if (hit.private && !(item.private && owner === db.viewer.userId)) {
        return { error: `${hit.name} is a Just me contact, so only your own Just me item can wait on them. Type the name instead.` };
      }
      return { patch: { waiting_on_contact_id: hit.id, waiting_on_name: null, waiting_since: since } };
    }
  }
  return { patch: { waiting_on_contact_id: null, waiting_on_name: wanted.slice(0, 120), waiting_since: since } };
}


/** The Waiting on field on update_task and update_insurance_policy (HOUP-837). */
export const WAITING_ON = z
  .string()
  .max(120)
  .nullable()
  .optional()
  .describe('Who it now waits on: a contact\'s name or id (get_contacts), or any name ("the bank"). The days count from the first time it is set. null: not waiting any more.');


/** The `tag` input of add_update: first names of members to tag (HOUP-876). */
export const TAG = z
  .array(z.string().min(1).max(60))
  .max(10)
  .optional()
  .describe("Names of household members to tag (any case). Each gets a push, as an @ tag in the app does. Only people who can see the item can be tagged.");

/**
 * The people an update tags, by first name, as the app's @ list offers them:
 * members who can see the item, never the writer. An unknown name, or one who
 * cannot see a Just me item, is refused rather than dropped, so the caller
 * learns the tag did not go out. The content gains "@Name" where it lacks it,
 * so the tag shows in the app.
 */
export function updateTags(
  names: ReadonlyMap<string, string>,
  item: CommentItemPrivacy,
  writer: string,
  tag: readonly string[] | undefined,
  content: string,
): { ids: string[]; content: string } | { error: string } {
  if (!tag?.length) return { ids: [], content };
  const readers = new Set(itemReaders(item, [...names.keys()]));
  const ids: string[] = [];
  let text = content;
  const others = new Map([...names].filter(([uid]) => uid !== writer));
  for (const raw of tag) {
    const found = findMember(others, raw);
    const id = "id" in found ? found.id : null;
    if (!id || !readers.has(id)) return { error: `Cannot tag "${raw}": not someone else in the household who can see this item` };
    if (ids.includes(id)) continue;
    ids.push(id);
    const name = names.get(id)!;
    if (!text.toLowerCase().includes(`@${name.toLowerCase()}`)) text = `@${name} ${text}`;
  }
  return { ids, content: text };
}
