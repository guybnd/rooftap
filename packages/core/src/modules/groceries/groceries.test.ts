import { afterEach, describe, expect, it } from 'vitest';
import { addAmounts, qtyLabel, GROCERY_UNDO_LABELS, freshnessWindow, parseGroceryShow, formatEntryQuantity, groceryAislesMatching, grocerySearchAddOptions, groceryQuickAddMatches, isReAddDismissed, parseGroceryEntry, recentGroceryPicks, sortGroceriesFlat, suggestReAdd, unitQtyMax, unitQtyStep, grocerySearchEnter, grocerySearchResults, grocerySearchResultsEmpty, isAisleName } from './groceries';
import type { LibraryOverride } from './item-library';
import { grocerySearchRowSub } from './use-grocery-search';
import type { GroceryItem } from '../../types';

function item(overrides: Partial<GroceryItem> = {}): GroceryItem {
  return {
    id: 'gi1',
    group_id: 'g1',
    name: 'Milk',
    aisle: 'dairy_eggs',
    quantity: null,
    unit: null,
    status: 'needed',
    notes: null,
    assigned_to: null,
    private: false,
    template_key: null,
    sort_order: 0,
    created_by: null,
    updated_by: null,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-06-01T00:00:00.000Z',
    deleted: false,
    recurrence_days: null,
    status_changed_at: null,
    last_purchased_at: null,
    last_price: null,
    lowest_price: null,
    expiry_date: null,
    shelf_life_days: null,
    price_cents: null,
    is_essential: false,
    recipe_note: null,
    recipe_source_id: null,
    re_add_snoozed_until: null,
    re_add_dismissed_at: null,
    ...overrides,
  } as GroceryItem;
}

describe('sortGroceriesFlat', () => {
  it('orders by status tier: needed -> bought -> have, regardless of essential', () => {
    const items = [
      item({ id: 'have', name: 'Z', status: 'have', is_essential: true }),
      item({ id: 'bought', name: 'A', status: 'bought' }),
      item({ id: 'needed', name: 'M', status: 'needed' }),
    ];
    const sorted = sortGroceriesFlat(items);
    expect(sorted.map((i) => i.id)).toEqual(['needed', 'bought', 'have']);
  });

  it('ranks essentials ahead of non-essentials within the same status tier', () => {
    const items = [
      item({ id: 'plain', name: 'Bananas', status: 'needed', is_essential: false }),
      item({ id: 'essential', name: 'Zucchini', status: 'needed', is_essential: true }),
    ];
    const sorted = sortGroceriesFlat(items);
    expect(sorted.map((i) => i.id)).toEqual(['essential', 'plain']);
  });

  it('breaks ties by name, case-insensitive and numeric-aware', () => {
    const items = [
      item({ id: 'item10', name: 'Item 10' }),
      item({ id: 'apple-lower', name: 'apple' }),
      item({ id: 'item2', name: 'Item 2' }),
      item({ id: 'Apple-upper', name: 'Apple' }),
    ];
    const sorted = sortGroceriesFlat(items);
    // Case-insensitive: the two "apple" rows sort adjacent (input order between
    // ties, stable sort). Numeric-aware: "Item 2" before "Item 10", not lexical.
    expect(sorted.map((i) => i.id)).toEqual(['apple-lower', 'Apple-upper', 'item2', 'item10']);
  });

  it('sorts a row with a missing name without throwing (null-guarded per sort.ts)', () => {
    const items = [
      item({ id: 'named', name: 'Bread' }),
      { ...item({ id: 'unnamed' }), name: undefined } as unknown as GroceryItem,
    ];
    expect(() => sortGroceriesFlat(items)).not.toThrow();
    const sorted = sortGroceriesFlat(items);
    expect(sorted).toHaveLength(2);
  });

  it('sorts rows with a missing status or is_essential without throwing', () => {
    const items = [
      item({ id: 'named', name: 'Bread' }),
      { ...item({ id: 'no-status' }), status: undefined } as unknown as GroceryItem,
      { ...item({ id: 'no-essential' }), is_essential: undefined } as unknown as GroceryItem,
    ];
    expect(() => sortGroceriesFlat(items)).not.toThrow();
    const sorted = sortGroceriesFlat(items);
    expect(sorted).toHaveLength(3);
  });

  it('does not mutate the input array', () => {
    const items = [item({ id: 'b', name: 'B' }), item({ id: 'a', name: 'A' })];
    const original = [...items];
    sortGroceriesFlat(items);
    expect(items).toEqual(original);
  });

  it('handles empty and single-item inputs', () => {
    expect(sortGroceriesFlat([])).toEqual([]);
    const single = [item({ id: 'only' })];
    expect(sortGroceriesFlat(single)).toEqual(single);
  });
});

describe('suggestReAdd with rows that are still syncing or malformed', () => {
  const today = '2026-06-20';
  const stale = (overrides: Record<string, unknown> = {}) =>
    item({ status: 'have', status_changed_at: '2026-06-01T09:00:00.000Z', shelf_life_days: 7, ...overrides } as Partial<GroceryItem>);

  it('skips bad rows and still suggests the good ones', () => {
    const rows = [
      stale({ id: 'num-date', status_changed_at: 1717232400000 }),
      stale({ id: 'obj-date', status_changed_at: {} }),
      stale({ id: 'no-name', name: undefined, shelf_life_days: null }),
      stale({ id: 'num-name', name: 42, shelf_life_days: null }),
      stale({ id: 'bad-snooze', re_add_snoozed_until: 20260701 }),
      stale({ id: 'bad-days', shelf_life_days: '7' }),
      stale({ id: 'bad-dismiss', re_add_dismissed_at: 5 }),
      undefined as unknown as GroceryItem,
      stale({ id: 'good' }),
    ];
    const ids = suggestReAdd(rows, new Map(), today).map((i) => i.id);
    expect(ids).toContain('good');
    expect(ids).not.toContain('num-date');
    expect(ids).not.toContain('obj-date');
    expect(ids).not.toContain('no-name');
    expect(ids).not.toContain('num-name');
  });

  it('never throws, whatever a row holds', () => {
    const weird = [{}, { status: 'have' }, { status: 'have', status_changed_at: '' }, { status: 'have', status_changed_at: 'x', name: [] }];
    expect(() => suggestReAdd(weird as unknown as GroceryItem[], new Map(), today)).not.toThrow();
  });
});

describe('the day an item was got', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  // 8 am on 2 June in Sydney, still 1 June in UTC; 8 pm on 1 June in New York, already 2 June in UTC.
  it.each([
    ['Australia/Sydney', '2026-06-01T22:00:00.000Z', '2026-06-02', '2026-06-09', '2026-06-10'],
    ['America/New_York', '2026-06-02T00:00:00+00:00', '2026-06-01', '2026-06-08', '2026-06-09'],
  ])('is the local one in %s', (zone, got, gotDay, lastDay, dayAfter) => {
    process.env.TZ = zone;
    const milk = item({ status: 'have', status_changed_at: got, shelf_life_days: 7 });
    expect(freshnessWindow(got, 7, gotDay)).toMatchObject({ elapsedDays: 0, remainingDays: 7 });
    expect(suggestReAdd([milk], undefined, lastDay)).toEqual([]);
    expect(suggestReAdd([milk], undefined, dayAfter).map((i) => i.daysOverdue)).toEqual([1]);
  });
});

describe('suggestReAdd dismissal', () => {
  const today = '2026-06-20';
  // Marked have-it on Jun 1 with a 7-day shelf life: 12 days overdue by today.
  const stale = (overrides: Partial<GroceryItem> = {}) =>
    item({ status: 'have', status_changed_at: '2026-06-01T09:00:00.000Z', shelf_life_days: 7, ...overrides });

  it('suggests an overdue have-it item that was never dismissed', () => {
    expect(suggestReAdd([stale()], undefined, today).map((i) => i.id)).toEqual(['gi1']);
  });

  it('hides an item dismissed after it was marked have-it', () => {
    const dismissed = stale({ re_add_dismissed_at: '2026-06-15T18:00:00.000Z' });
    expect(suggestReAdd([dismissed], undefined, today)).toEqual([]);
  });

  it('suggests it again once the item has been bought since the dismissal', () => {
    // Dismissed Jun 15, then bought and marked have-it again Jun 16 (+7d = overdue by Jun 24).
    const rebought = stale({
      re_add_dismissed_at: '2026-06-15T18:00:00.000Z',
      status_changed_at: '2026-06-16T10:00:00.000Z',
    });
    expect(suggestReAdd([rebought], undefined, '2026-06-30').map((i) => i.id)).toEqual(['gi1']);
  });

  it('compares instants, not strings (server +00:00 vs client Z)', () => {
    expect(
      isReAddDismissed({
        status_changed_at: '2026-06-01T09:00:00+00:00',
        re_add_dismissed_at: '2026-06-01T09:00:00.500Z',
      }),
    ).toBe(true);
    expect(isReAddDismissed({ status_changed_at: '2026-06-01T09:00:00Z', re_add_dismissed_at: null })).toBe(false);
  });
});

describe('grocerySearchAddOptions', () => {
  const lib = (item_name: string, extra: Partial<LibraryOverride> = {}): LibraryOverride => ({
    item_name,
    shelf_life_days: null,
    typical_price_cents: null,
    aisle: null,
    ...extra,
  });

  it('offers nothing for an empty query', () => {
    expect(grocerySearchAddOptions([], [lib('Milk')], '   ')).toEqual({
      addName: null,
      addAisle: 'other',
      librarySuggestions: [],
      quantity: null,
      unit: null,
    });
  });

  it('offers the query as a new item even when a partial match is on the list', () => {
    const r = grocerySearchAddOptions([item({ name: 'Oat milk' })], [], ' milk ');
    expect(r.addName).toBe('milk');
    expect(r.addAisle).toBe('dairy_eggs');
  });

  it('does not offer a name the list already has, plural-insensitively', () => {
    expect(grocerySearchAddOptions([item({ name: 'Eggs' })], [], 'egg').addName).toBeNull();
  });

  it('suggests library entries not on the list, exact match first, and skips tombstones', () => {
    const r = grocerySearchAddOptions(
      [item({ name: 'Greek yogurt' })],
      [lib('Yogurt tubes'), lib('Greek yogurt'), lib('Yogurt', { aisle: 'dairy_eggs' }), lib('Yogurt bites', { hidden: true })],
      'yogurt'
    );
    expect(r.librarySuggestions.map((o) => o.item_name)).toEqual(['Yogurt', 'Yogurt tubes']);
    // The exact library entry is the add, so the plain fallback is dropped.
    expect(r.addName).toBeNull();
  });

  it("guesses the aisle from the library before the built-in catalog, else 'other'", () => {
    expect(grocerySearchAddOptions([], [lib('Bananas', { aisle: 'pantry' })], 'banana').addAisle).toBe('pantry');
    expect(grocerySearchAddOptions([], [], 'banana').addAisle).toBe('produce');
    expect(grocerySearchAddOptions([], [], 'zzqx').addAisle).toBe('other');
  });
});

describe('grocerySearchResults', () => {
  const lib = (item_name: string, extra: Partial<LibraryOverride> = {}): LibraryOverride => ({
    item_name,
    shelf_life_days: null,
    typical_price_cents: null,
    aisle: null,
    ...extra,
  });

  it('puts rows you already have first, exact name, then starts-with, then contains', () => {
    const r = grocerySearchResults(
      [
        item({ id: 'a', name: 'Whole chicken', status: 'have' }),
        item({ id: 'b', name: 'Chicken breast', status: 'have' }),
        item({ id: 'c', name: 'Chicken', status: 'bought' }),
        item({ id: 'd', name: 'Milk', status: 'have' }),
      ],
      [lib('Chickpeas', { aisle: 'pantry' })],
      'chicken'
    );
    expect(r.items.map((i) => i.name)).toEqual(['Chicken', 'Chicken breast', 'Whole chicken']);
    // The list already has "Chicken", so the plain add is dropped; the library still shows.
    expect(r.addName).toBeNull();
    expect(grocerySearchResults([], [lib('Chickpeas')], 'chick').librarySuggestions.map((o) => o.item_name)).toEqual(['Chickpeas']);
  });

  it('keeps one row per name, the needed one when both exist', () => {
    const r = grocerySearchResults(
      [item({ id: 'h', name: 'Eggs', status: 'have' }), item({ id: 'n', name: 'eggs', status: 'needed' })],
      [],
      'egg'
    );
    expect(r.items.map((i) => i.id)).toEqual(['n']);
  });

  it('reads the name out of a quantity ("2 chick") and keeps the quantity for the add', () => {
    const r = grocerySearchResults([item({ name: 'Chicken breast', status: 'have' })], [], '2 chick');
    expect(r.items).toHaveLength(1);
    expect(r.addName).toBe('chick');
    expect(r.quantity).toBe(2);
  });

  it('is empty for a blank query, and for an aisle name with nothing named like it', () => {
    expect(grocerySearchResultsEmpty(grocerySearchResults([item({ name: 'Milk' })], [], '  '))).toBe(true);
    expect(grocerySearchResultsEmpty(grocerySearchResults([item({ name: 'Milk', aisle: 'dairy_eggs' })], [], 'dairy'))).toBe(true);
  });

  it('takes fuzzy name hits after the rows that contain the query, so a typo finds the row', () => {
    const chicken = item({ id: 'c', name: 'Chicken', status: 'have' });
    const r = grocerySearchResults([chicken, item({ id: 'k', name: 'Chiken stock', status: 'have' })], [], 'chiken', undefined, [chicken]);
    expect(r.items.map((i) => i.name)).toEqual(['Chiken stock', 'Chicken']);
  });

  it('caps the rows', () => {
    const many = Array.from({ length: 9 }, (_, i) => item({ id: String(i), name: `Cheese ${i}`, status: 'have' }));
    expect(grocerySearchResults(many, [], 'cheese').items).toHaveLength(6);
  });
});

describe('parseGroceryEntry', () => {
  it.each([
    ['milk', 'milk', null, null],
    ['2 milk', 'milk', 2, null],
    ['2x milk', 'milk', 2, null],
    ['2 x milk', 'milk', 2, null],
    ['2 milk chocolate', 'milk chocolate', 2, null],
    ['milk x2', 'milk', 2, null],
    ['milk ×3', 'milk', 3, null],
    ['500g butter', 'butter', 500, 'g'],
    ['1.5 kg rice', 'rice', 1.5, 'kg'],
    ['1,5 L milk', 'milk', 1.5, 'L'],
    ['3 cans tomatoes', 'tomatoes', 3, 'can'],
    ['1/2 kg mince', 'mince', 0.5, 'kg'],
    ['1 1/2 kg mince', 'mince', 1.5, 'kg'],
    ['½ cup sugar', 'sugar', 0.5, 'cup'],
    ['1½ L milk', 'milk', 1.5, 'L'],
    ['1,000 g flour', 'flour', 1000, 'g'],
    ['1000g flour', 'flour', 1000, 'g'],
    ['1500 ml stock', 'stock', 1500, 'ml'],
    ['2 x 400g tomatoes', 'tomatoes', 800, 'g'],
    ['2 cups rice', 'rice', 2, 'cup'],
    ['1/0 eggs', '1/0 eggs', null, null],
    ['1000 island dressing', '1000 island dressing', null, null],
    ['2 xanthan gum', 'xanthan gum', 2, null],
    ['2 x-large eggs', 'x-large eggs', 2, null],
    ['2x-large eggs', '2x-large eggs', null, null],
    ['7up', '7up', null, null],
    ['0 eggs', '0 eggs', null, null],
    ['2', '2', null, null],
  ])('%s', (input, name, quantity, unit) => {
    expect(parseGroceryEntry(input)).toEqual({ name, quantity, unit });
  });

  it.each([[0.1 + 0.2, null, '0.3'], [1 / 3, 'cup', '0.33 cup'], [2, null, '2'], [1.25, 'kg', '1.25 kg'], [0.5, 'cup', '0.5 cup']])(
    'shows %s %s as %s',
    (quantity, unit, label) => expect(qtyLabel(item({ quantity, unit }))).toBe(label),
  );

  it.each([
    [[[500, 'g'], [1, 'kg']], [[1.5, 'kg']]],
    [[[2, null], [3, null]], [[5, null]]],
    [[[2, 'cup'], [200, 'g'], [1, 'cups']], [[3, 'cup'], [200, 'g']]],
    [[[null, 'g'], [0.1, 'L'], [200, 'ml']], [[0.3, 'L']]],
  ] as [[number | null, string | null][], [number, string | null][]][])('adds %j up to %j', (from, to) => {
    expect(addAmounts(from.map(([quantity, unit]) => ({ quantity, unit })))).toEqual(to.map(([quantity, unit]) => ({ quantity, unit })));
  });

  it('formats the parsed quantity', () => {
    expect(formatEntryQuantity({ quantity: 2, unit: null })).toBe('×2');
    expect(formatEntryQuantity({ quantity: 500, unit: 'g' })).toBe('500g');
    expect(formatEntryQuantity({ quantity: 3, unit: 'can' })).toBe('3 can');
    expect(formatEntryQuantity({ quantity: null, unit: null })).toBeNull();
  });
});

describe('groceryAislesMatching', () => {
  it('matches the first word of a built-in label and custom aisle names', () => {
    expect(groceryAislesMatching('dai')).toEqual(['dairy_eggs']);
    expect(groceryAislesMatching('Produce')).toEqual(['produce']);
    expect(groceryAislesMatching('eggs')).toEqual([]);
    expect(groceryAislesMatching('da')).toEqual([]);
    expect(groceryAislesMatching('baby', [{ id: 'a', group_id: 'g', name: 'Baby stuff', color: 'pink', sort_order: 0 }])).toEqual(['Baby stuff']);
  });

  it('stops offering an aisle name as a new item', () => {
    expect(grocerySearchAddOptions([], [], 'dairy').addName).toBeNull();
    expect(grocerySearchAddOptions([], [], 'eggs').addName).toBe('eggs');
  });
});

describe('grocerySearchAddOptions quantities', () => {
  it('matches on the name and carries the quantity', () => {
    const r = grocerySearchAddOptions([item({ name: 'Oat milk' })], [], '2 milk');
    expect(r).toMatchObject({ addName: 'milk', quantity: 2, unit: null });
    expect(grocerySearchAddOptions([item({ name: 'Milk' })], [], '2 milk').addName).toBeNull();
  });
});

describe('recentGroceryPicks', () => {
  it('lists non-needed items newest first, one per name', () => {
    const picks = recentGroceryPicks([
      item({ id: 'a', name: 'Milk', status: 'needed', status_changed_at: '2026-10-10T00:00:00Z' }),
      item({ id: 'b', name: 'Bread', status: 'have', status_changed_at: '2026-10-01T00:00:00Z' }),
      item({ id: 'c', name: 'Eggs', status: 'bought', status_changed_at: '2026-10-05T00:00:00Z' }),
      item({ id: 'd', name: 'Egg', status: 'have', status_changed_at: '2026-09-01T00:00:00Z' }),
    ]);
    expect(picks.map((p) => p.id)).toEqual(['c', 'b']);
  });
});

describe('GROCERY_UNDO_LABELS', () => {
  it('names a single item and counts a batch', () => {
    expect(GROCERY_UNDO_LABELS.added(1, 'Milk')).toBe('Milk added to list');
    expect(GROCERY_UNDO_LABELS.added(3, 'Milk')).toBe('3 items added to list');
    expect(GROCERY_UNDO_LABELS.reset(2)).toBe('2 items back to Needed');
  });
});

describe("grocery Show switch", () => {
  it("parses a stored value and falls back to all", () => {
    expect(parseGroceryShow("needed")).toBe("needed");
    expect(parseGroceryShow("all")).toBe("all");
    expect(parseGroceryShow(null)).toBe("all");
    expect(parseGroceryShow("junk")).toBe("all");
  });
});

describe('unit-aware quantity steps', () => {
  it('steps and caps by unit, any case', () => {
    expect(['kg', 'G', 'litres', 'ml', null, 'pack'].map(unitQtyStep)).toEqual([0.5, 50, 0.25, 50, 1, 1]);
    expect(['kg', 'grams', 'L', 'millilitre', undefined].map(unitQtyMax)).toEqual([50, 5000, 20, 5000, 999]);
  });
});

describe('groceryQuickAddMatches', () => {
  const lib = (item_name: string): LibraryOverride => ({ item_name, shelf_life_days: null, typical_price_cents: null, aisle: null });

  it('waits for two letters', () => {
    expect(groceryQuickAddMatches([item({ name: 'Soda' })], [], 's')).toEqual({ items: [], library: [], exact: null });
  });

  it('finds bought rows, exact name first, and library entries not on the list', () => {
    const soda = item({ id: 'a', name: 'Soda', status: 'have' });
    const water = item({ id: 'b', name: 'Soda water', status: 'have' });
    const baking = item({ id: 'c', name: 'Baking soda', status: 'needed' });
    const out = groceryQuickAddMatches([water, baking, soda, item({ id: 'd', name: 'Milk' })], [lib('Soda'), lib('Soda bread')], 'soda');
    expect(out.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(out.exact?.id).toBe('a');
    expect(out.library.map((l) => l.item_name)).toEqual(['Soda bread']);
  });

  it('keeps one row per name and prefers the needed one', () => {
    const out = groceryQuickAddMatches([item({ id: 'a', name: 'Soda', status: 'have' }), item({ id: 'b', name: 'soda', status: 'needed' })], [], 'Soda');
    expect(out.items.map((i) => i.id)).toEqual(['b']);
  });

  it('caps the total', () => {
    const rows = ['Soda 1', 'Soda 2', 'Soda 3'].map((name, i) => item({ id: String(i), name, status: 'have' }));
    const out = groceryQuickAddMatches(rows, [lib('Soda 4'), lib('Soda 5')], 'soda', 4);
    expect(out.items).toHaveLength(3);
    expect(out.library.map((l) => l.item_name)).toEqual(['Soda 4']);
  });
});

describe('grocerySearchEnter', () => {
  const lib = (item_name: string, aisle: string | null = null): LibraryOverride => ({ item_name, shelf_life_days: null, typical_price_cents: null, aisle });
  it('brings back a row you have with exactly that name', () => {
    const r = grocerySearchResults([item({ id: 'p', name: 'Parmesan', status: 'have' })], [], 'parmesan');
    expect(grocerySearchEnter(r, 'parmesan')).toEqual({ kind: 'need', item: r.items[0] });
  });
  it('says a needed row is already on the list', () => {
    const r = grocerySearchResults([item({ id: 'p', name: 'Parmesan', status: 'needed' })], [], 'Parmesan');
    expect(grocerySearchEnter(r, 'Parmesan')?.kind).toBe('already');
  });
  it('takes an exact library entry before the typed name', () => {
    const r = grocerySearchResults([], [lib('Chickpeas', 'pantry')], 'chickpeas');
    expect(grocerySearchEnter(r, 'chickpeas')).toEqual({ kind: 'library', entry: lib('Chickpeas', 'pantry') });
  });
  it('adds the typed name when nothing matches exactly, and nothing for a bare aisle name', () => {
    const r = grocerySearchResults([item({ id: 'p', name: 'Parmesan', status: 'have' })], [], 'pa');
    expect(grocerySearchEnter(r, 'pa')?.kind).toBe('plain');
    expect(grocerySearchEnter(grocerySearchResults([], [], 'dairy'), 'dairy')).toBeNull();
  });
});

describe('isAisleName and grocerySearchRowSub', () => {
  it('matches a whole aisle name, not a prefix', () => {
    expect(isAisleName('dairy')).toBe(true);
    expect(isAisleName('pan')).toBe(false);
  });
  it('writes the aisle and the price', () => {
    expect(grocerySearchRowSub('pantry', 300)).toMatch(/^Pantry · ~\$3/);
    expect(grocerySearchRowSub('pantry', null)).toBe('Pantry');
  });
});
