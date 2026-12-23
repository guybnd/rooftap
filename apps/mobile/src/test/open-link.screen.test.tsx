// A tab page stays mounted, so a link that opens one item on it (a search hit,
// a contact's row, the Assistant's rows) has to work each time it is followed,
// not only the first (lib/use-open-link.ts).
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup } from '@testing-library/react';
import { CAPTURE_LINKS, closeCommentsSheet, getCommentsSheet } from '@homeup/core';
import { renderScreen } from './render-screen';
import { row } from './rows';

const st = vi.hoisted(() => ({ params: {} as Record<string, string | undefined>, opened: [] as string[] }));
vi.mock('expo-router', async () => {
  const { stubModule } = await import('./stub-module');
  return stubModule({
    useLocalSearchParams: () => st.params,
    useGlobalSearchParams: () => ({}),
    usePathname: () => '/home',
    useSegments: () => [],
    useFocusEffect: () => {},
    useIsFocused: () => true,
    useRouter: () => ({ setParams: (p: Record<string, undefined>) => void (st.params = { ...st.params, ...p }), push() {}, replace() {}, navigate() {} }),
    useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
  });
});

/** The item card a page opens: what it shows, and its close button. */
type Card = { shown: string | null; close: () => void };
const card = vi.hoisted(() => ({ current: null as Card | null }));
const sheet = vi.hoisted(() => (item: string) => (p: Record<string, unknown> & { onOpenChange: (open: boolean) => void }) => {
  const held = (p[item] ?? (p.policies as { id: string }[] | undefined)?.[p.index as number]) as { id: string } | null | undefined;
  card.current = { shown: p.open === false ? null : held?.id ?? null, close: () => p.onOpenChange(false) };
  return null;
});
vi.mock('@/features/insurance/policy-card-sheet', () => ({ PolicyCardSheet: sheet('policy') }));
vi.mock('@/components/cars/car-sheet', () => ({ CarSheet: sheet('car') }));
vi.mock('@/components/contacts/contact-sheet', () => ({ ContactSheet: sheet('contact') }));
vi.mock('@/components/places/place-sheet', () => ({ PlaceSheet: sheet('place') }));

const form = vi.hoisted(() => ({ current: null as Card | null }));
vi.mock('@/features/calendar/event-modal', () => ({
  EventModal: (p: { open: boolean; event?: { id: string }; onClose: () => void }) => {
    form.current = { shown: p.open ? (p.event?.id ?? 'new') : null, close: p.onClose };
    return null;
  },
}));

// A page left up would use the next page's link.
afterEach(cleanup);
beforeEach(() => {
  st.params = {};
  card.current = null;
});

const PAGES = [
  ['insurance', 'policy', 'insurance_policies', () => import('../app/(tabs)/insurance/index'), { title: 'Car cover', kind: 'car', quotes: [], people: [], covers: [], status: 'active', renewal_date: '2027-03-01' }],
  ['cars', 'open', 'cars', () => import('../app/(tabs)/cars/index'), { name: 'Mazda' }],
  ['contacts', 'open', 'contacts', () => import('../app/(tabs)/contacts/index'), { name: 'Plumber' }],
  ['places', 'open', 'places', () => import('../app/(tabs)/places/index'), { name: 'Garage' }],
] as const;

it.each(PAGES)('a link to the same item on %s opens it every time', async (module, param, table, load, fields) => {
  const { default: Screen } = await load();
  st.params = { [param]: 'x-1' };
  const page = await renderScreen(Screen, { tables: { [table]: [row(table as never, { id: 'x-1', ...fields } as never)] }, modules: [module] });
  const follow = async (params: Record<string, string>) => {
    st.params = params;
    await act(async () => page.rerender(<Screen />));
  };
  await vi.waitFor(() => expect(card.current?.shown).toBe('x-1'));
  for (let i = 0; i < 2; i++) {
    await act(async () => card.current!.close());
    expect(card.current?.shown ?? null).toBeNull();
    await follow({});
    await follow({ [param]: 'x-1' });
    expect(card.current?.shown).toBe('x-1');
  }
});

const COMMENTED = [
  ['task', 'household', 'household_tasks', () => import('../app/(tabs)/tasks/index'), { title: 'Fix the tap', deleted: false, done: false }],
  ['cost', 'costs', 'cost_items', () => import('../app/(tabs)/costs/index'), { name: 'Fix the tap', category: 'other', cadence: 'monthly', amount_cents: 1000, start_date: '2026-01-01', price_changes: [] }],
  ['setup', 'setup', 'setup_items', () => import('../app/(tabs)/setup/index'), { name: 'Fix the tap', room: 'Kitchen', status: 'need', priority: 'medium', deleted: false }],
] as const;

it.each(COMMENTED)('a comment push on a %s opens its comments at that comment every time', async (kind, module, table, load, fields) => {
  const { default: Screen } = await load();
  const link = { focus: 'x-1', comment: 'c-1' };
  st.params = link;
  const page = await renderScreen(Screen, { tables: { [table]: [row(table as never, { id: 'x-1', ...fields } as never)] }, modules: [module] });
  await vi.waitFor(() => expect(getCommentsSheet()).toMatchObject({ kind, entityId: 'x-1', title: 'Fix the tap', highlightId: 'c-1' }));
  // Closed, it stays closed while the page is up, until the link is followed again.
  await act(async () => closeCommentsSheet());
  await act(async () => page.rerender(<Screen />));
  expect(getCommentsSheet()).toBeNull();
  st.params = link;
  await act(async () => page.rerender(<Screen />));
  expect(getCommentsSheet()?.highlightId).toBe('c-1');
  closeCommentsSheet();
});

it("the Capture sheet's Event cell opens the new event form every time", async () => {
  const { default: Screen } = await import('../app/(tabs)/calendar/index');
  const link = Object.fromEntries(new URLSearchParams(CAPTURE_LINKS.event.split('?')[1]));
  st.params = link;
  const page = await renderScreen(Screen, { modules: ['calendar', 'household'] });
  await vi.waitFor(() => expect(form.current?.shown).toBe('new'));
  await act(async () => form.current!.close());
  expect(form.current?.shown).toBeNull();
  st.params = link;
  await act(async () => page.rerender(<Screen />));
  expect(form.current?.shown).toBe('new');
});

it('a link to the same occasion puts it in focus every time', async () => {
  const { default: Screen } = await import('../app/(tabs)/occasions/index');
  const occasion = (id: string, title: string, date: string) =>
    row('occasions', { id, title, date, kind: 'other', yearly: false, deleted: false, hidden_from: [] } as never);
  st.params = { focus: 'later' };
  const page = await renderScreen(Screen, { tables: { occasions: [occasion('soon', 'Housewarming', '2099-01-05'), occasion('later', 'Anniversary', '2099-06-01')] as never }, modules: ['occasions'] });
  const button = (text: string) => [...page.container.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;
  // The card in focus is headed by its occasion, beside its Edit button.
  const picked = () => button('Edit').parentElement!.textContent;
  const settle = () => act(async () => new Promise((done) => setTimeout(done, 400)));
  await settle();
  expect(picked()).toContain('Anniversary');
  await act(async () => button('Housewarming').click());
  expect(picked()).toContain('Housewarming');
  st.params = {};
  await act(async () => page.rerender(<Screen />));
  st.params = { focus: 'later' };
  await act(async () => page.rerender(<Screen />));
  await settle();
  expect(picked()).toContain('Anniversary');
});
