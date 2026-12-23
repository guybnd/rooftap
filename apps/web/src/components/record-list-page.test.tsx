// @vitest-environment jsdom
// Cars, Places and Contacts are one page (record-list-page.tsx): each shows its
// own words and rows, a click opens the record, a right-click its menu, and
// Add opens an empty form.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ items: [] as unknown[], open: null as string | null, path: '/', replace: vi.fn() }));
vi.mock('@homeup/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@homeup/core')>();
  const source = () => ({ items: state.items, loaded: true, add: vi.fn(() => null), update: vi.fn(), remove: vi.fn(() => vi.fn()), linkedItems: () => [] });
  return { ...actual, useCars: source, usePlaces: source, useContacts: source };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.open ? { open: state.open } : {}),
  usePathname: () => state.path,
}));
vi.mock('@/lib/data-cache', () => ({
  useDataCache: () => ({ group: { id: 'g1', region: 'AU' }, currentUserId: 'me', isOnline: true, loading: false, groupMembers: [], memberProfiles: {} }),
}));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
// The record's own page and its form have their own parts; here only which record they get counts.
type Seen = { open?: boolean; isOpen?: boolean; car?: { name: string } | null; place?: { name: string } | null; contact?: { name: string } | null };
const seen = vi.hoisted(
  () => (what: string) =>
    function Seen(p: Seen) {
      return p.open || p.isOpen ? <div data-testid={what}>{(p.car ?? p.place ?? p.contact)?.name ?? 'new'}</div> : null;
    },
);
vi.mock('@/components/cars/car-sheet', () => ({ CarSheet: seen('sheet') }));
vi.mock('@/components/cars/car-form-sheet', () => ({ CarFormSheet: seen('form') }));
vi.mock('@/components/places/place-sheet', () => ({ PlaceSheet: seen('sheet') }));
vi.mock('@/components/places/place-form-sheet', () => ({ PlaceFormSheet: seen('form') }));
vi.mock('@/components/contacts/contact-sheet', () => ({ ContactSheet: seen('sheet') }));
vi.mock('@/components/contacts/contact-form-sheet', () => ({ ContactFormSheet: seen('form') }));

import CarsPage from '@/app/cars/page';
import ContactsPage from '@/app/contacts/page';
import PlacesPage from '@/app/places/page';

const PAGES = [
  { name: 'Cars', Page: CarsPage, path: '/cars', items: [{ id: '1', name: 'Mazda', plate: 'ABC123' }, { id: '2', name: 'Vespa', plate: null }], meta: 'ABC123', empty: 'No cars yet' },
  { name: 'Places', Page: PlacesPage, path: '/places', items: [{ id: '1', name: 'Bondi flat', role: 'own', country: 'AU' }, { id: '2', name: 'Haifa flat', role: 'rent', country: 'IL' }], meta: /Australia/, empty: 'No places yet' },
  { name: 'Contacts', Page: ContactsPage, path: '/contacts', items: [{ id: '1', name: 'Dana Levi', role: 'Broker', office: 'Harel', country: 'IL', private: true, created_by: 'me' }, { id: '2', name: 'Sam Lee', role: null, office: null, country: null, private: false }], meta: /Broker/, empty: 'No contacts yet' },
];

beforeEach(() => {
  // A mouse, so a right-click opens the row menu.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: /pointer: ?fine/.test(query), addEventListener: () => {}, removeEventListener: () => {} }));
  state.open = null;
  state.replace.mockClear();
});
afterEach(cleanup);

describe.each(PAGES)('$name', ({ name, Page, path, items, meta, empty }) => {
  const draw = async (rows: unknown[]) => {
    state.path = path;
    state.items = rows;
    const r = render(<Page />);
    await act(async () => {});
    return r;
  };
  const first = items[0]!.name;

  it('shows its records, and a click opens one', async () => {
    await draw(items);
    expect(screen.getAllByText(meta).length).toBeGreaterThan(0);
    expect(screen.queryAllByLabelText('Just me').length).toBe(name === 'Contacts' ? 1 : 0);
    fireEvent.click(screen.getByText(first));
    expect(screen.getByTestId('sheet').textContent).toBe(first);
  });

  it('opens the menu of a row on a right-click', async () => {
    await draw(items);
    fireEvent.contextMenu(screen.getByText(first));
    fireEvent.click(await screen.findByText('Edit'));
    expect((await screen.findByTestId('form')).textContent).toBe(first);
  });

  it('opens the record its link names, and Add opens an empty form', async () => {
    state.open = '2';
    await draw(items);
    expect(screen.getByTestId('sheet').textContent).toBe(items[1]!.name);
    // The link is used up, so the same link works again.
    expect(state.replace).toHaveBeenCalledWith(path, { scroll: false });
    fireEvent.click(screen.getByText('Add'));
    expect(screen.getByTestId('form').textContent).toBe('new');
  });

  it('says what to add when it is empty', async () => {
    await draw([]);
    expect(screen.getByText(empty)).toBeTruthy();
  });
});
