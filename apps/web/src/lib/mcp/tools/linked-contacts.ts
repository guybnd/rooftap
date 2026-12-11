import { compareStrings, type Contact, type ContactEntityType, type ContactLink } from "@homeup/core";
import type { ToolData } from "../tool-data";

// HOUP-839: the contacts linked to items (to-dos, policies), for the tools
// that list those items. Read through `db`, so a "Just me" contact is named
// only to its owner. Callers pass only items the person can see.

export interface LinkedContact {
  id: string;
  name: string;
  role?: string;
}

/** Each item's linked contacts, by name. Items with none are left out. */
export async function linkedContacts(db: ToolData, entityType: ContactEntityType, entityIds: readonly string[]): Promise<Map<string, LinkedContact[]>> {
  const out = new Map<string, LinkedContact[]>();
  if (entityIds.length === 0) return out;
  const links = await db.rows<ContactLink>("contact_links", (q) => q.eq("entity_type", entityType).in("entity_id", [...entityIds]));
  if (links.length === 0) return out;
  const contacts = await db.rows<Contact>("contacts", (q) => q.in("id", [...new Set(links.map((l) => l.contact_id))]));
  const byId = new Map(contacts.map((c) => [c.id, c]));
  for (const l of links) {
    const c = byId.get(l.contact_id);
    if (!c) continue;
    const list = out.get(l.entity_id) ?? [];
    if (list.some((x) => x.id === c.id)) continue;
    list.push(c.role ? { id: c.id, name: c.name, role: c.role } : { id: c.id, name: c.name });
    out.set(l.entity_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => compareStrings(a.name, b.name));
  return out;
}
