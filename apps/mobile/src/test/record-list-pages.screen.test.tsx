// Cars, Places and Contacts are one page (components/record-list-page.tsx):
// each shows its own words and rows, a tap opens the record, Add opens an
// empty form, and a page with nothing in it says what to add.
import type * as React from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Tables } from './fake-supabase';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { settle } from './tab-pages';

const PAGES: { name: string; load: () => Promise<{ default: React.ComponentType }>; tables: Tables; rows: string[]; empty: string[] }[] = [
  {
    name: 'Cars',
    load: () => import('@/app/(tabs)/cars'),
    tables: { cars: [{ id: 'c1', name: 'Mazda', plate: 'ABC123' }, { id: 'c2', name: 'Vespa', plate: null }] },
    rows: ['Mazda', 'ABC123', 'Vespa'],
    empty: ['No cars yet', 'Add a car'],
  },
  {
    name: 'Places',
    load: () => import('@/app/(tabs)/places'),
    tables: { places: [{ id: 'p1', name: 'Bondi flat', role: 'own', country: 'AU' }, { id: 'p2', name: 'Haifa flat', role: 'rent', country: 'IL' }] },
    rows: ['Bondi flat', 'Australia', 'Haifa flat'],
    empty: ['No places yet', 'Add a place'],
  },
  {
    name: 'Contacts',
    load: () => import('@/app/(tabs)/contacts'),
    tables: { contacts: [{ id: 'k1', name: 'Dana Levi', role: 'Broker', office: 'Harel', country: 'IL', private: true, created_by: ME }, { id: 'k2', name: 'Sam Lee', role: null, office: null, country: null, private: false, created_by: ME }] },
    rows: ['Dana Levi', 'Broker', 'Sam Lee'],
    empty: ['No contacts yet', 'Add a contact'],
  },
];
afterEach(cleanup);

const modules = ['cars', 'places', 'contacts'];

describe.each(PAGES)('$name', ({ name, load, tables, rows, empty }) => {
  it('shows its records, and a tap opens one', async () => {
    const r = await renderScreen((await load()).default, { tables, modules });
    await settle();
    for (const word of [name, ...rows]) expect(r.text()).toContain(word);
    const before = document.body.textContent ?? '';
    fireEvent.click(screen.getAllByText(rows[0]!)[0]!);
    await settle();
    expect((document.body.textContent ?? '').length).toBeGreaterThan(before.length);
  });

  it('says what to add when it is empty', async () => {
    const r = await renderScreen((await load()).default, { modules });
    await settle();
    for (const word of empty) expect(r.text()).toContain(word);
    fireEvent.click(screen.getByText('Add'));
    await settle();
  });
});
