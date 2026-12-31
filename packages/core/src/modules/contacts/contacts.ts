// Contacts module (HOUP-839): brokers, agents and providers, linked from
// policies and to-dos.
//
// The pure part of the module: the row types and the view helpers both apps'
// screens and the Assistant's tools use. Sorting, labels, the Hero, the links
// and each row's menu live here, never in a screen, so web and the phone
// can't drift. Hooks that read and write the stores are in use-contacts.ts.
import { recordRowMenu, type RecordListKind, type RecordRowHandlers } from '../../record-list';
import type { RowMenu } from '../../row-actions';
import { compareStrings } from '../../sort';
import { countryName } from '../insurance/insurance';

export interface Contact {
  id: string;
  group_id: string;
  name: string;
  /** "Insurance broker", "Pension agent". */
  role: string | null;
  /** ISO country code ('AU', 'IL'), or null. */
  country: string | null;
  phone: string | null;
  email: string | null;
  /** Where they sit ("Tel Aviv"). */
  office: string | null;
  notes: string | null;
  /** "Just me": only `created_by` sees it (row-level security too). */
  private: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

/** The kinds of item a contact can be linked from. */
export type ContactEntityType = 'household_task' | 'insurance_policy' | 'place' | 'car' | 'health_check';

export const CONTACT_ENTITY_TYPES: readonly ContactEntityType[] = ['household_task', 'insurance_policy', 'place', 'car', 'health_check'];

export interface ContactLink {
  id: string;
  group_id: string;
  contact_id: string;
  entity_type: ContactEntityType;
  entity_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

const collator = new Intl.Collator('en', { sensitivity: 'base' });

/** By name, A to Z. */
export function sortContacts(rows: readonly Contact[]): Contact[] {
  return rows.slice().sort((a, b) => collator.compare(a.name, b.name) || compareStrings(a.id, b.id));
}

/** The line under the name: "Insurance broker · Israel". Null when there is neither. */
export function contactSub(c: Pick<Contact, 'role' | 'country'>): string | null {
  const parts = [c.role?.trim(), c.country ? countryName(c.country) : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** How an item's Contact row names it: "Mira Levi, broker" (the role's last word, lower case). */
export function contactShortLabel(c: Pick<Contact, 'name' | 'role'>): string {
  const word = c.role?.trim().split(/\s+/).pop()?.toLowerCase();
  return word ? `${c.name}, ${word}` : c.name;
}

/** A phone number as a tel: link (spaces, dashes and brackets dropped). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** The rows on a contact's page, in the mock's order: Phone, Email, Office. Empty fields are left out. */
export function contactDetailRows(c: Contact): { id: 'phone' | 'email' | 'office'; label: string; value: string; href: string | null }[] {
  const rows: { id: 'phone' | 'email' | 'office'; label: string; value: string; href: string | null }[] = [];
  if (c.phone?.trim()) rows.push({ id: 'phone', label: 'Phone', value: c.phone.trim(), href: telHref(c.phone) });
  if (c.email?.trim()) rows.push({ id: 'email', label: 'Email', value: c.email.trim(), href: `mailto:${c.email.trim()}` });
  if (c.office?.trim()) rows.push({ id: 'office', label: 'Office', value: c.office.trim(), href: null });
  return rows;
}

/** The Hero (Hearth H1): how many contacts. */
export function contactsLede(items: readonly Contact[]): { value: number; label: string; caption: string } {
  const countries = new Set(items.map((c) => c.country).filter((c): c is string => !!c));
  return {
    value: items.length,
    label: items.length === 1 ? 'contact' : 'contacts',
    caption: items.length
      ? countries.size
        ? [...countries].sort().map(countryName).join(' · ')
        : 'Brokers, agents and providers'
      : 'Nothing here yet',
  };
}

/** The row's second line on the Contacts list, or null for none. */
export function contactMeta(c: Contact): string | null {
  return contactSub(c) ?? (c.phone?.trim() || c.email?.trim() || null);
}

/** Live links between live contacts and items, one per pair. */
function liveLinks(links: readonly ContactLink[], contactIds: ReadonlySet<string>): ContactLink[] {
  const seen = new Set<string>();
  const out: ContactLink[] = [];
  for (const l of links) {
    if (l.deleted || !contactIds.has(l.contact_id)) continue;
    const key = `${l.contact_id}|${l.entity_type}|${l.entity_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(l);
  }
  return out;
}

/** The contacts linked to one item, by name. */
export function contactsForEntity(
  contacts: readonly Contact[],
  links: readonly ContactLink[],
  entityType: ContactEntityType,
  entityId: string,
): Contact[] {
  const byId = new Map(contacts.filter((c) => !c.deleted).map((c) => [c.id, c]));
  const ids = new Set(
    liveLinks(links, new Set(byId.keys()))
      .filter((l) => l.entity_type === entityType && l.entity_id === entityId)
      .map((l) => l.contact_id),
  );
  return sortContacts([...ids].map((id) => byId.get(id)!));
}

/** The links of one contact, newest first. */
export function linksForContact(links: readonly ContactLink[], contactId: string): ContactLink[] {
  return liveLinks(links, new Set([contactId]))
    .filter((l) => l.contact_id === contactId)
    .sort((a, b) => compareStrings(b.created_at || '\uffff', a.created_at || '\uffff'));
}

/** The live link between a contact and an item, if there is one (deleted ones too with `withDeleted`). */
export function findContactLink(
  links: readonly ContactLink[],
  contactId: string,
  entityType: ContactEntityType,
  entityId: string,
  withDeleted = false,
): ContactLink | undefined {
  const match = links.filter((l) => l.contact_id === contactId && l.entity_type === entityType && l.entity_id === entityId);
  return match.find((l) => !l.deleted) ?? (withDeleted ? match[0] : undefined);
}

/** The Contact row's value on an item sheet: "Mira Levi, broker", "Mira Levi +1", or "None". */
export function contactRowValue(linked: readonly Contact[]): string {
  if (!linked.length) return 'None';
  const first = contactShortLabel(linked[0]!);
  return linked.length === 1 ? first : `${linked[0]!.name} +${linked.length - 1}`;
}

/**
 * The row's menu (Hearth §13.7): web draws it on a right-click
 * (useRowContextMenu), the phone on a long press (useRowMenuSheet).
 */
export function contactRowMenu(c: Contact, h: RecordRowHandlers): RowMenu {
  return recordRowMenu(c.name, 'Contact', h);
}

/** A new contact's fields from a form; null when it has no name. */
export function contactFromInput(input: {
  name: string;
  role?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  office?: string | null;
  notes?: string | null;
  private?: boolean;
}): Pick<Contact, 'name' | 'role' | 'country' | 'phone' | 'email' | 'office' | 'notes' | 'private'> | null {
  const name = input.name.trim();
  if (!name) return null;
  const clean = (v: string | null | undefined) => v?.trim() || null;
  return {
    name,
    role: clean(input.role),
    country: clean(input.country)?.toUpperCase() ?? null,
    phone: clean(input.phone),
    email: clean(input.email),
    office: clean(input.office),
    notes: clean(input.notes),
    private: !!input.private,
  };
}

/** One row of a contact's "Linked" list. */
export interface ContactLinkedItem {
  linkId: string;
  entityType: ContactEntityType;
  entityId: string;
  title: string;
  /** "Policy", "9 days", "Done". */
  value: string;
  /** The tile's section and glyph: a policy wears Insurance's shield, a to-do a clock, a place a house, a car a car, a health check a heart. */
  sectionId: 'insurance' | 'household' | 'places' | 'cars' | 'health';
  glyph: 'shield' | 'clock' | 'house' | 'car' | 'heart';
  /** Where it opens. */
  href: string;
}

/** A to-do's due date on the Linked list, as the mock writes it: "9 days", "Today", "2 days late". */
export function contactTaskDueValue(task: { done: boolean; due_date: string | null }, daysUntil: (iso: string) => number): string {
  if (task.done) return 'Done';
  if (!task.due_date) return 'To-do';
  const d = daysUntil(task.due_date);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d < 0) return d === -1 ? '1 day late' : `${-d} days late`;
  return `${d} days`;
}

/**
 * A contact's "Linked" list: the items this person can see, places, cars and health checks first,
 * then policies (as in the mock), then to-dos by due date. A link whose item is not here
 * (not synced yet, someone's "Just me" item, deleted) is left out.
 */
export function contactLinkedItems(
  links: readonly ContactLink[],
  contactId: string,
  items: {
    tasks: readonly { id: string; title: string; done: boolean; due_date: string | null; deleted?: boolean }[];
    policies: readonly { id: string; title: string; deleted?: boolean }[];
    places?: readonly { id: string; name: string; deleted?: boolean }[];
    cars?: readonly { id: string; name: string; deleted?: boolean }[];
    checks?: readonly { id: string; title: string; deleted?: boolean }[];
  },
  daysUntil: (iso: string) => number,
): ContactLinkedItem[] {
  const tasks = new Map(items.tasks.filter((t) => !t.deleted).map((t) => [t.id, t]));
  const policies = new Map(items.policies.filter((p) => !p.deleted).map((p) => [p.id, p]));
  const places = new Map((items.places ?? []).filter((p) => !p.deleted).map((p) => [p.id, p]));
  const cars = new Map((items.cars ?? []).filter((c) => !c.deleted).map((c) => [c.id, c]));
  const checks = new Map((items.checks ?? []).filter((c) => !c.deleted).map((c) => [c.id, c]));
  const placeRows: ContactLinkedItem[] = [];
  const policyRows: ContactLinkedItem[] = [];
  const taskRows: (ContactLinkedItem & { due: string })[] = [];
  for (const l of linksForContact(links, contactId)) {
    if (l.entity_type === 'place') {
      const p = places.get(l.entity_id);
      if (p) placeRows.push({ linkId: l.id, entityType: l.entity_type, entityId: p.id, title: p.name, value: 'Place', sectionId: 'places', glyph: 'house', href: `/places?open=${p.id}` });
    } else if (l.entity_type === 'car') {
      const c = cars.get(l.entity_id);
      if (c) placeRows.push({ linkId: l.id, entityType: l.entity_type, entityId: c.id, title: c.name, value: 'Car', sectionId: 'cars', glyph: 'car', href: `/cars?open=${c.id}` });
    } else if (l.entity_type === 'health_check') {
      const c = checks.get(l.entity_id);
      if (c) placeRows.push({ linkId: l.id, entityType: l.entity_type, entityId: c.id, title: c.title, value: 'Check', sectionId: 'health', glyph: 'heart', href: `/health?open=${c.id}` });
    } else if (l.entity_type === 'insurance_policy') {
      const p = policies.get(l.entity_id);
      if (p) policyRows.push({ linkId: l.id, entityType: l.entity_type, entityId: p.id, title: p.title, value: 'Policy', sectionId: 'insurance', glyph: 'shield', href: `/insurance?policy=${p.id}` });
    } else if (l.entity_type === 'household_task') {
      const t = tasks.get(l.entity_id);
      if (t)
        taskRows.push({
          linkId: l.id,
          entityType: l.entity_type,
          entityId: t.id,
          title: t.title,
          value: contactTaskDueValue(t, daysUntil),
          sectionId: 'household',
          glyph: 'clock',
          href: `/tasks?focus=${t.id}`,
          due: t.done ? '￿' : (t.due_date ?? '￾'),
        });
    }
  }
  placeRows.sort((a, b) => collator.compare(a.title, b.title));
  policyRows.sort((a, b) => collator.compare(a.title, b.title));
  taskRows.sort((a, b) => compareStrings(a.due, b.due) || collator.compare(a.title, b.title));
  return [...placeRows, ...policyRows, ...taskRows.map(({ due: _due, ...row }) => row)];
}

/**
 * The country chips on the contact form: none, the household's country, the
 * picked one, the countries other contacts use, then up to six that match
 * what is typed. `all` is regionsToOptions() (built once by the screen).
 */
export function contactCountryChoices(
  home: string | null | undefined,
  picked: string,
  used: readonly (string | null)[],
  query: string,
  all: readonly { value: string; primary: string; searchText?: string }[],
): { value: string; label: string }[] {
  const q = query.trim().toLowerCase();
  const found = q ? all.filter((c) => `${c.primary} ${c.searchText ?? ''}`.toLowerCase().includes(q)).slice(0, 6).map((c) => c.value) : [];
  const codes = [...new Set([(home ?? '').toUpperCase(), picked, ...used.map((u) => u ?? ''), ...found].filter(Boolean))];
  return [{ value: '', label: 'None' }, ...codes.map((code) => ({ value: code, label: countryName(code) }))];
}

/** The contacts to offer in a Contact row's picker: up to `limit` matching what is typed, else the first ones A to Z. */
export function contactPickerChoices(candidates: readonly Contact[], query: string, limit = 6): Contact[] {
  const q = query.trim().toLowerCase();
  const hits = q ? candidates.filter((c) => [c.name, c.role, c.office].some((v) => v?.toLowerCase().includes(q))) : candidates;
  return hits.slice(0, limit);
}

/** What the Contacts page says. */
export const CONTACTS_LIST: RecordListKind<Contact> = {
  sectionId: 'contacts',
  title: 'Contacts',
  lede: contactsLede,
  empty: { title: 'No contacts yet', description: 'Add the broker, agent or provider you call, then link them from a policy or a to-do.', add: 'Add a contact' },
  meta: contactMeta,
  isPrivate: (c) => c.private,
  menu: contactRowMenu,
};
