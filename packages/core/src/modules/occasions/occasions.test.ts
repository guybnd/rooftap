import { describe, expect, it } from 'vitest';
import {
  ideasForOccasion,
  buildGiftIdea,
  buildGiftWant,
  buildOccasion,
  daysToOccasion,
  defaultHiddenFrom,
  giftCostName,
  giftCostsToReveal,
  hidesFromSomeoneNew,
  ideaKeptFrom,
  keepFromHints,
  keptFromLabel,
  nextOccasionDay,
  occasionSpend,
  occasionsOnDay,
  isOnCalendar,
  occasionSubtitle,
  pastGiftDay,
  pastGifts,
  occasionWhenLabel,
  planGiftCost,
  previousOccasionDay,
  sortOccasions,
  surpriseOver,
  takenBy,
  weekdayDayMonthLabel,
  wishlistOccasion,
  type GiftIdea,
  type Occasion,
} from './occasions';
import { buildPlanToBuyCost, buildPlanToBuyTask, isKeptFrom, planToBuyTitle } from '../shopper/shopper';

const GUY = 'u-guy';
const TEGAN = 'u-tegan';
const profiles = {
  [GUY]: { email: 'guy@example.com', name: 'Guy B', avatar: null },
  [TEGAN]: { email: 'tegan@example.com', name: 'Tegan', avatar: null },
};

function occasion(over: Partial<Occasion> = {}): Occasion {
  return {
    ...buildOccasion({ id: 'o1', groupId: 'g', title: "Tegan's birthday", kind: 'birthday', date: '1990-11-15', personId: TEGAN, createdBy: GUY }),
    ...over,
  };
}

function idea(over: Partial<GiftIdea> = {}): GiftIdea {
  return {
    ...buildGiftIdea({ id: 'i1', groupId: 'g', title: 'Linen robe', occasionId: 'o1', forUserId: TEGAN, priceCents: 8900, hiddenFrom: [TEGAN], createdBy: GUY }),
    created_at: '2026-10-01T00:00:00Z',
    ...over,
  };
}

describe('occasion days', () => {
  it('repeats every year, today included', () => {
    const o = occasion();
    expect(nextOccasionDay(o, '2026-10-23')).toBe('2026-11-15');
    expect(nextOccasionDay(o, '2026-11-15')).toBe('2026-11-15');
    expect(nextOccasionDay(o, '2026-11-16')).toBe('2027-11-15');
    expect(daysToOccasion(o, '2026-10-23')).toBe(23);
  });

  it('puts 29 February on the 28th in other years', () => {
    const o = occasion({ date: '2000-02-29' });
    expect(nextOccasionDay(o, '2026-01-01')).toBe('2026-02-28');
    expect(nextOccasionDay(o, '2027-03-01')).toBe('2028-02-29');
  });

  it('gives a one-off day once, then never again', () => {
    const o = occasion({ date: '2026-12-01', repeats: false });
    expect(nextOccasionDay(o, '2026-10-23')).toBe('2026-12-01');
    expect(nextOccasionDay(o, '2026-12-02')).toBeNull();
    expect(occasionWhenLabel(o, '2026-12-02')).toBe('Passed');
  });

  it('starts a day added for a future year in that year', () => {
    const o = occasion({ date: '2028-05-01' });
    expect(nextOccasionDay(o, '2026-10-23')).toBe('2028-05-01');
    expect(previousOccasionDay(o, '2026-10-23')).toBeNull();
  });

  it('finds the last time it fell, before today', () => {
    const o = occasion();
    expect(previousOccasionDay(o, '2026-11-15')).toBe('2025-11-15');
    expect(previousOccasionDay(o, '2026-11-16')).toBe('2026-11-15');
  });

  it('labels when it is', () => {
    expect(occasionWhenLabel(occasion(), '2026-11-15')).toBe('Today');
    expect(occasionWhenLabel(occasion(), '2026-11-14')).toBe('Tomorrow');
    expect(occasionWhenLabel(occasion(), '2026-10-23')).toBe('23 days');
    expect(occasionWhenLabel(occasion({ date: '2020-02-14' }), '2026-10-23')).toBe('Feb');
    expect(weekdayDayMonthLabel('2026-11-15')).toBe('Sun 15 Nov');
  });

  it('sorts soonest first, with passed one-off days last', () => {
    const list = [
      occasion({ id: 'a', title: 'Christmas', date: '2000-12-25' }),
      occasion({ id: 'b', title: 'Old party', date: '2025-01-01', repeats: false }),
      occasion({ id: 'c', title: 'Tegan', date: '1990-11-15' }),
    ];
    expect(sortOccasions(list, '2026-10-23').map((o) => o.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('on the calendar', () => {
  it('falls on its day every year, a one-off only once, and not when switched off', () => {
    const birthday = occasion();
    const party = occasion({ id: 'o2', title: 'Party', repeats: false, date: '2026-11-15' });
    const hidden = occasion({ id: 'o3', title: 'Quiet one', on_calendar: false });
    expect(occasionsOnDay([birthday, party, hidden], '2026-11-15').map((o) => o.id)).toEqual(['o2', 'o1']);
    expect(occasionsOnDay([birthday, party], '2027-11-15').map((o) => o.id)).toEqual(['o1']);
    expect(occasionsOnDay([birthday], '1989-11-15')).toEqual([]);
    expect(occasionsOnDay([birthday], '2026-11-16')).toEqual([]);
  });

  it('is on unless switched off, and a new occasion only carries the field when asked', () => {
    expect(isOnCalendar(occasion())).toBe(true);
    expect(isOnCalendar(occasion({ on_calendar: false }))).toBe(false);
    expect('on_calendar' in occasion()).toBe(false);
    const withField = buildOccasion({ id: 'o4', groupId: 'g', title: 'x', kind: 'other', date: '2026-01-01', onCalendar: false, createdBy: GUY });
    expect(withField.on_calendar).toBe(false);
  });
});

describe('keep it from', () => {
  it('keeps a gift from the member it is for, never from yourself or a name', () => {
    expect(defaultHiddenFrom(TEGAN, GUY, [GUY, TEGAN])).toEqual([TEGAN]);
    expect(defaultHiddenFrom(GUY, GUY, [GUY, TEGAN])).toEqual([]);
    expect(defaultHiddenFrom(null, GUY, [GUY, TEGAN])).toEqual([]);
    expect(defaultHiddenFrom('u-left', GUY, [GUY, TEGAN])).toEqual([]);
  });

  it('names who it is kept from', () => {
    expect(keptFromLabel([TEGAN], profiles)).toBe('Kept from Tegan');
    expect(keptFromLabel([TEGAN, GUY], profiles)).toBe('Kept from Tegan and Guy');
    expect(keptFromLabel([], profiles)).toBeNull();
  });

  it('replaces the row only when it hides from someone new', () => {
    expect(hidesFromSomeoneNew([], [TEGAN])).toBe(true);
    expect(hidesFromSomeoneNew([TEGAN], [TEGAN])).toBe(false);
    expect(hidesFromSomeoneNew([TEGAN], [])).toBe(false);
    expect(hidesFromSomeoneNew([TEGAN], [TEGAN, GUY])).toBe(true);
  });

  it('shows a member only a date on their own occasion', () => {
    const o = occasion();
    expect(occasionSubtitle(o, [], TEGAN, profiles, '2026-10-23')).toBe('15 Nov');
    expect(occasionSubtitle(o, [idea()], GUY, profiles, '2026-10-23')).toBe('15 Nov · 1 idea, kept from Tegan');
    const shared = occasion({ id: 'o2', title: 'Our anniversary', kind: 'anniversary', person_id: null, date: '2019-02-14' });
    expect(occasionSubtitle(shared, [], GUY, profiles, '2026-10-23')).toBe('14 Feb · shared');
  });

  it('says who a surprise is kept from, with or without ideas', () => {
    const party = occasion({ id: 'o3', title: 'Party', kind: 'other', person_id: null, date: '2026-12-30', hidden_from: [TEGAN] });
    expect(occasionSubtitle(party, [], GUY, profiles, '2026-10-23')).toBe('30 Dec · kept from Tegan');
    expect(occasionSubtitle(party, [idea({ occasion_id: 'o3' })], GUY, profiles, '2026-10-23')).toBe('30 Dec · 1 idea, kept from Tegan');
  });
});

describe('who an idea is kept from', () => {
  const party = { hidden_from: [TEGAN] };

  it('adds everyone the occasion is kept from', () => {
    expect(ideaKeptFrom({ chosen: [], occasion: party, me: GUY, createdBy: GUY })).toEqual([TEGAN]);
    expect(ideaKeptFrom({ chosen: ['u-sam', TEGAN], occasion: party, me: GUY, createdBy: GUY })).toEqual(['u-sam', TEGAN]);
    expect(ideaKeptFrom({ chosen: ['u-sam'], occasion: null, me: GUY })).toEqual(['u-sam']);
  });

  it('never hides an idea from the person saving it, nor one from its author because of the occasion', () => {
    expect(ideaKeptFrom({ chosen: [GUY], occasion: { hidden_from: [GUY, TEGAN] }, me: GUY })).toEqual([TEGAN]);
    expect(ideaKeptFrom({ chosen: [], occasion: party, me: GUY, createdBy: TEGAN })).toEqual([]);
  });

  it('says why the switch stays on', () => {
    expect(keepFromHints({ names: ['Tegan'], occasionNames: ['Tegan'], revealOn: null, budget: false })[0]).toBe(
      'The occasion is kept from Tegan, so its ideas are too',
    );
  });
});

describe('gift budget', () => {
  it('adds up spent and planned', () => {
    expect(
      occasionSpend([
        { status: 'booked', price_cents: 14000 },
        { status: 'watching', price_cents: 8900 },
        { status: 'idea', price_cents: null },
      ]),
    ).toEqual({ spent: 14000, planned: 22900 });
  });

  it('calls a kept gift only "Gift" until the day has passed', () => {
    const o = occasion();
    expect(giftCostName(idea(), o, '2026-10-23', '2026-11-15')).toBe('Gift');
    expect(surpriseOver(o, '2026-10-23', '2026-11-16')).toBe(true);
    expect(giftCostName(idea(), o, '2026-10-23', '2026-11-16')).toBe('Linen robe');
    expect(giftCostName(idea({ hidden_from: [] }), o, '2026-10-23', '2026-10-23')).toBe('Linen robe');
    // Bought after this year's day: kept until next year's.
    expect(giftCostName(idea(), o, '2026-11-20', '2026-12-01')).toBe('Gift');
  });

  it('makes, updates and removes the Budget line with no store', () => {
    const o = occasion();
    let n = 0;
    const newId = () => `c${++n}`;
    const made = planGiftCost({ idea: idea(), inBudget: true, occasion: o, existing: null, newId, today: '2026-10-23' });
    expect(made.change.kind).toBe('create');
    if (made.change.kind !== 'create') return;
    expect(made.change.cost).toMatchObject({ name: 'Gift', provider: null, amount: 8900, linked_section: 'occasions', category: 'purchase' });
    expect(made.idea.cost_item_id).toBe('c1');

    const existing = { id: 'c1', name: 'Gift', amount: 8900, start_date: '2026-10-23' };
    const same = planGiftCost({ idea: made.idea, inBudget: true, occasion: o, existing, newId, today: '2026-10-24' });
    expect(same.change.kind).toBe('none');
    const pricier = planGiftCost({ idea: { ...made.idea, price_cents: 9900 }, inBudget: true, occasion: o, existing, newId, today: '2026-10-24' });
    expect(pricier.change).toEqual({ kind: 'update', id: 'c1', patch: { name: 'Gift', amount: 9900 } });
    const out = planGiftCost({ idea: made.idea, inBudget: false, occasion: o, existing, newId, today: '2026-10-24' });
    expect(out.change).toEqual({ kind: 'remove', id: 'c1' });
    expect(out.idea.cost_item_id).toBeNull();
  });

  it('names the line once the day has passed', () => {
    const ideas = [idea({ cost_item_id: 'c1' })];
    const occasions = new Map([['o1', occasion()]]);
    const costs = new Map([['c1', { id: 'c1', name: 'Gift', start_date: '2026-10-23', deleted: false }]]);
    expect(giftCostsToReveal(ideas, occasions, costs, '2026-11-15')).toEqual([]);
    expect(giftCostsToReveal(ideas, occasions, costs, '2026-11-16')).toEqual([{ id: 'c1', name: 'Linen robe' }]);
  });
});

describe('links', () => {
  it('watches the price kept from the same people, needed a few days early', () => {
    const want = buildGiftWant({ id: 'w1', idea: idea(), occasion: occasion(), today: '2026-10-23', createdBy: GUY });
    expect(want).toMatchObject({ title: 'Linen robe', hidden_from: [TEGAN], need_by: '2026-11-12', budget_cents: 8900, status: 'watching' });
  });

  it('keeps a kept watch out of Plan to buy names', () => {
    const want = buildGiftWant({ id: 'w1', idea: idea(), occasion: occasion(), today: '2026-10-23', createdBy: GUY });
    const offer = { store: 'Myer', price_cents: 8900, url: 'https://example.com/robe' };
    expect(planToBuyTitle(want, 'Myer')).toBe('Buy a gift');
    expect(buildPlanToBuyTask({ id: 't1', want, offer, priceLabel: '$89' })).toMatchObject({ title: 'Buy a gift', notes: null });
    expect(buildPlanToBuyCost({ id: 'c1', want, offer })).toMatchObject({ name: 'Gift', provider: null });
    expect(isKeptFrom(want, TEGAN)).toBe(true);
    expect(isKeptFrom(want, GUY)).toBe(false);
    const open = { ...want, hidden_from: [] };
    expect(planToBuyTitle(open, 'Myer')).toBe('Buy Linen robe at Myer');
  });

  it('files a taken wish under its owner\'s next birthday', () => {
    const list = [occasion(), occasion({ id: 'o2', title: 'Christmas', kind: 'holiday', person_id: null })];
    expect(wishlistOccasion(TEGAN, list, '2026-10-23')?.id).toBe('o1');
    expect(wishlistOccasion(GUY, list, '2026-10-23')).toBeNull();
    expect(takenBy({ id: 'w1' }, [idea({ wishlist_item_id: 'w1' })])?.id).toBe('i1');
  });
});

describe('occasions on Home', () => {
  const base = { group_id: 'g', person_id: null, notes: null, on_calendar: true, created_by: null, created_at: '', updated_at: '', deleted: false };
  it('lists the coming days as all-day items that open Occasions and cannot be ticked', async () => {
    const { occasionsHomeAgendaItems } = await import('./slots');
    const items = occasionsHomeAgendaItems(
      [
        { ...base, id: 'o1', title: "Mum's birthday", kind: 'birthday', date: '1960-11-02', repeats: true } as never,
        { ...base, id: 'o2', title: 'Old party', kind: 'other', date: '2026-10-01', repeats: false } as never,
        { ...base, id: 'o3', title: 'Hidden day', kind: 'other', date: '2026-10-30', repeats: false, on_calendar: false } as never,
      ],
      null,
      '2026-10-28',
      14,
    );
    expect(items.map((i) => [i.title, i.dueDate])).toEqual([["Mum's birthday", '2026-11-02']]);
    expect(items[0]).toMatchObject({ type: 'module', dueTime: null, module: { id: 'occasions', href: '/occasions?focus=o1', completable: false } });
  });
});

describe('ideasForOccasion', () => {
  it('does not crash on a just-saved idea the server has not stamped yet, and lists it last', () => {
    const fresh = { ...idea({ id: 'new' }), created_at: null as unknown as string };
    const list = ideasForOccasion([fresh, idea({ id: 'old' }), idea({ id: 'other', occasion_id: 'x' })], occasion(), '2026-10-23');
    expect(list.map((i) => i.id)).toEqual(['old', 'new']);
  });
});

describe('gifts start fresh each year (HOUP-1150)', () => {
  const mum = { id: 'o1', date: '1960-12-21', repeats: true };
  const gift = (settled_on: string | null, over: Partial<GiftIdea> = {}) => idea({ id: 'fig', title: 'Fiddle leaf fig', status: 'bought', price_cents: 18_000, settled_on, ...over });
  const now = (g: GiftIdea, today: string) => ideasForOccasion([g], mum, today).length;

  it('counts a gift through the day itself and moves it on the day after', () => {
    const g = gift('2026-12-10');
    expect(['2026-12-20', '2026-12-21', '2026-12-22'].map((d) => now(g, d))).toEqual([1, 1, 0]);
    expect(pastGifts([g], mum, '2026-12-23')).toEqual([{ day: '2026-12-21', label: 'Last year', ideas: [g], spentCents: 18_000 }]);
  });

  it('keeps a gift bought after the day for the next one', () => {
    expect(now(gift('2026-12-22'), '2026-12-23')).toBe(1);
    expect(now(gift('2026-12-22'), '2027-12-21')).toBe(1);
    expect(pastGiftDay(gift('2026-12-22'), mum, '2027-12-22')).toBe('2027-12-21');
  });

  it('keeps every idea nobody bought', () => {
    expect(now(gift(null, { status: 'idea' }), '2026-12-23')).toBe(1);
    expect(now(gift(null, { status: 'watching' }), '2026-12-23')).toBe(1);
  });

  it('counts a gift with no day yet, as an older server sends it', () => {
    expect(now(gift(null), '2026-12-23')).toBe(1);
  });

  it('keeps one list per year, the latest first', () => {
    const years = pastGifts([gift('2024-12-01', { id: 'a' }), gift('2026-12-01', { id: 'b' }), gift('2024-12-05', { id: 'c' })], mum, '2026-12-23');
    expect(years.map((y) => [y.label, y.ideas.map((i) => i.id), y.spentCents])).toEqual([['Last year', ['b'], 18_000], ['2024', ['a', 'c'], 36_000]]);
  });

  it('uses 28 February in a year with no 29th', () => {
    const leap = { id: 'o1', date: '2000-02-29', repeats: true };
    expect(pastGiftDay(gift('2027-02-28'), leap, '2027-02-28')).toBeNull();
    expect(pastGiftDay(gift('2027-02-28'), leap, '2027-03-01')).toBe('2027-02-28');
  });

  it('leaves a day that comes once as it is', () => {
    const wedding = { id: 'o1', date: '2026-12-21', repeats: false };
    expect(ideasForOccasion([gift('2026-12-10')], wedding, '2027-01-10')).toHaveLength(1);
    expect(pastGifts([gift('2026-12-10')], wedding, '2027-01-10')).toEqual([]);
  });
});
