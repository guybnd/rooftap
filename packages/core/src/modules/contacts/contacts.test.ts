import { describe, expect, it } from 'vitest';
import { arrangeRowActions } from '../../row-actions';
import {
  contactDetailRows,
  contactFromInput,
  contactLinkedItems,
  contactRowMenu,
  contactRowValue,
  contactShortLabel,
  contactSub,
  contactTaskDueValue,
  contactsForEntity,
  contactsLede,
  findContactLink,
  sortContacts,
  telHref,
  type Contact,
  type ContactLink,
} from './contacts';
import { contactsSearchHits } from './slots';

function contact(over: Partial<Contact>): Contact {
  return {
    id: 'c',
    group_id: 'g',
    name: 'Mira Levi',
    role: null,
    country: null,
    phone: null,
    email: null,
    office: null,
    notes: null,
    private: false,
    created_by: 'u1',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    deleted: false,
    ...over,
  };
}

function link(over: Partial<ContactLink>): ContactLink {
  return {
    id: 'l',
    group_id: 'g',
    contact_id: 'c',
    entity_type: 'insurance_policy',
    entity_id: 'p1',
    created_by: 'u1',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    deleted: false,
    ...over,
  };
}

describe('contacts', () => {
  it('sorts by name, ignoring case', () => {
    const sorted = sortContacts([contact({ id: 'b', name: 'yossi' }), contact({ id: 'a', name: 'Avi' }), contact({ id: 'c', name: 'mira' })]);
    expect(sorted.map((c) => c.name)).toEqual(['Avi', 'mira', 'yossi']);
  });

  it('writes the sub line and the short label as the mock does', () => {
    const mira = contact({ role: 'Insurance broker', country: 'IL' });
    expect(contactSub(mira)).toBe('Insurance broker · Israel');
    expect(contactShortLabel(mira)).toBe('Mira Levi, broker');
    expect(contactSub(contact({}))).toBeNull();
    expect(contactShortLabel(contact({}))).toBe('Mira Levi');
  });

  it('lists Phone, Email, Office in order, with links, leaving out empty ones', () => {
    const rows = contactDetailRows(contact({ phone: '+972 50-123 4567', email: 'mira@example.com', office: 'Tel Aviv' }));
    expect(rows.map((r) => r.label)).toEqual(['Phone', 'Email', 'Office']);
    expect(rows[0]!.href).toBe('tel:+972501234567');
    expect(rows[1]!.href).toBe('mailto:mira@example.com');
    expect(rows[2]!.href).toBeNull();
    expect(contactDetailRows(contact({ email: '  ' }))).toEqual([]);
    expect(telHref('(02) 9999 0000')).toBe('tel:0299990000');
  });

  it('counts contacts and names their countries in the Hero', () => {
    expect(contactsLede([])).toEqual({ value: 0, label: 'contacts', caption: 'Nothing here yet' });
    const lede = contactsLede([contact({ country: 'IL' }), contact({ id: 'd', country: 'AU' })]);
    expect(lede.value).toBe(2);
    expect(lede.caption).toBe('Australia · Israel');
    expect(contactsLede([contact({})]).label).toBe('contact');
  });

  it('finds the contacts of one item, once each, leaving out deleted links and contacts', () => {
    const contacts = [contact({ id: 'a', name: 'Avi' }), contact({ id: 'm' }), contact({ id: 'gone', deleted: true })];
    const links = [
      link({ id: '1', contact_id: 'm' }),
      link({ id: '2', contact_id: 'm' }),
      link({ id: '3', contact_id: 'a' }),
      link({ id: '4', contact_id: 'gone' }),
      link({ id: '5', contact_id: 'a', entity_id: 'p2' }),
      link({ id: '6', contact_id: 'x', deleted: true }),
    ];
    expect(contactsForEntity(contacts, links, 'insurance_policy', 'p1').map((c) => c.id)).toEqual(['a', 'm']);
    expect(contactRowValue([])).toBe('None');
    expect(contactRowValue([contact({ role: 'Insurance broker' })])).toBe('Mira Levi, broker');
    expect(contactRowValue(contactsForEntity(contacts, links, 'insurance_policy', 'p1'))).toBe('Avi +1');
  });

  it('finds a deleted link only when asked, so linking again revives it', () => {
    const links = [link({ id: 'old', deleted: true })];
    expect(findContactLink(links, 'c', 'insurance_policy', 'p1')).toBeUndefined();
    expect(findContactLink(links, 'c', 'insurance_policy', 'p1', true)?.id).toBe('old');
  });

  it('builds the Linked list: policies first, then to-dos by due date, only items this person sees', () => {
    const links = [
      link({ id: 't-late', entity_type: 'household_task', entity_id: 't2' }),
      link({ id: 'p', entity_type: 'insurance_policy', entity_id: 'p1' }),
      link({ id: 't-soon', entity_type: 'household_task', entity_id: 't1' }),
      link({ id: 'hidden', entity_type: 'household_task', entity_id: 'someone-elses' }),
      link({ id: 'other', contact_id: 'other', entity_type: 'insurance_policy', entity_id: 'p1' }),
    ];
    const days: Record<string, number> = { '2026-12-20': 9, '2026-12-30': 19 };
    const rows = contactLinkedItems(
      links,
      'c',
      {
        tasks: [
          { id: 't1', title: 'Get the new building policy schedule', done: false, due_date: '2026-12-20' },
          { id: 't2', title: 'Ask about the excess', done: false, due_date: '2026-12-30' },
        ],
        policies: [{ id: 'p1', title: 'Migdal building insurance' }],
      },
      (iso) => days[iso]!,
    );
    expect(rows.map((r) => [r.title, r.value, r.glyph])).toEqual([
      ['Migdal building insurance', 'Policy', 'shield'],
      ['Get the new building policy schedule', '9 days', 'clock'],
      ['Ask about the excess', '19 days', 'clock'],
    ]);
    expect(rows[0]!.href).toBe('/insurance?policy=p1');
    expect(rows[1]!.href).toBe('/tasks?focus=t1');
  });

  it('words a to-do due date', () => {
    const d = (n: number) => () => n;
    expect(contactTaskDueValue({ done: true, due_date: '2026-01-01' }, d(0))).toBe('Done');
    expect(contactTaskDueValue({ done: false, due_date: null }, d(0))).toBe('To-do');
    expect(contactTaskDueValue({ done: false, due_date: 'x' }, d(0))).toBe('Today');
    expect(contactTaskDueValue({ done: false, due_date: 'x' }, d(1))).toBe('Tomorrow');
    expect(contactTaskDueValue({ done: false, due_date: 'x' }, d(-1))).toBe('1 day late');
    expect(contactTaskDueValue({ done: false, due_date: 'x' }, d(-3))).toBe('3 days late');
  });

  it('cleans form input and refuses a contact with no name', () => {
    expect(contactFromInput({ name: '  ' })).toBeNull();
    expect(contactFromInput({ name: ' Mira ', role: ' ', country: 'il', email: ' a@b.c ', private: true })).toEqual({
      name: 'Mira',
      role: null,
      country: 'IL',
      phone: null,
      email: 'a@b.c',
      office: null,
      notes: null,
      private: true,
    });
  });

  it('builds the row menu: open, edit, then delete last', () => {
    const menu = contactRowMenu(contact({}), { onOpen: () => {}, onEdit: () => {}, onDelete: () => {} });
    expect(menu.title).toBe('Mira Levi');
    expect(arrangeRowActions(menu.actions).flat().map((a) => a.id)).toEqual(['open', 'edit', 'delete']);
  });

  it('searches by name and the other fields', () => {
    const hits = contactsSearchHits([contact({ role: 'Broker', phone: '050', deleted: false }), contact({ id: 'x', deleted: true })]);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.title).toBe('Mira Levi');
    expect(hits[0]!.keywords).toBe('Broker 050');
    expect(hits[0]!.href).toBe('/contacts?open=c');
  });
});
