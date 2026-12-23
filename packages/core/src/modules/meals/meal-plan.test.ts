import { describe, expect, it } from 'vitest';
import {
  agendaFromEvents,
  buildMealPlanEntry,
  cookName,
  cleanMealDraft,
  dishesMinutes,
  dishesTitle,
  draftableNights,
  formatMealMinutes,
  groceriesGoingOff,
  mealDishesByDate,
  mealDraftPrompt,
  mealEntriesByDate,
  mealNightHint,
  mealWeekDates,
  mealWeekName,
  mealWeekRangeLabel,
  mealWeekStart,
  nextDishPosition,
  nextDishRole,
  planMealNight,
  shadowedMealEntries,
  tonightLine,
  missingIngredientItem,
  weekShopping,
  type MealPlanEntry,
} from './meal-plan';
import { groceryAisleFor } from '../groceries/item-library';
import type { GroceryItem, Recipe, RecipeIngredient } from '../../types';

function recipe(id: string, title: string, minutes: [number | null, number | null] = [null, null]): Recipe {
  return {
    id,
    group_id: 'g',
    title,
    cuisines: [],
    method: null,
    instructions: null,
    servings: null,
    prep_minutes: minutes[0],
    cook_minutes: minutes[1],
    source: null,
    source_type: null,
    draft: false,
    created_by: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    deleted: false,
  };
}

function ing(recipeId: string, name: string, itemName: string | null = null): RecipeIngredient {
  return {
    id: `${recipeId}-${name}`,
    recipe_id: recipeId,
    group_id: 'g',
    name,
    item_name: itemName,
    quantity: null,
    unit: null,
    position: 0,
    created_at: '',
    updated_at: '',
    deleted: false,
  } as RecipeIngredient;
}

function grocery(name: string, status: GroceryItem['status'], extra: Partial<GroceryItem> = {}): GroceryItem {
  return { id: name, name, status, deleted: false, status_changed_at: null, shelf_life_days: null, expiry_date: null, ...extra } as GroceryItem;
}

function entry(date: string, fields: Partial<MealPlanEntry> = {}): MealPlanEntry {
  return { ...buildMealPlanEntry({ groupId: 'g', date, createdBy: null }), updated_at: '2026-10-27T10:00:00Z', ...fields };
}

const curry = recipe('curry', 'Thai green curry', [10, 25]);
const pizza = recipe('pizza', 'Homemade pizza', [40, 30]);
const rice = recipe('rice', 'Jasmine rice', [5, 15]);
const salad = recipe('salad', 'Garden salad', [10, null]);
const tart = recipe('tart', 'Lemon tart', [30, 45]);
const recipesById = new Map([curry, pizza, rice, salad, tart].map((r) => [r.id, r]));

describe('the week', () => {
  it('starts on the Monday on or before a date', () => {
    expect(mealWeekStart('2026-10-27')).toBe('2026-10-26'); // Tuesday
    expect(mealWeekStart('2026-10-26')).toBe('2026-10-26'); // Monday
    expect(mealWeekStart('2026-11-01')).toBe('2026-10-26'); // Sunday
  });

  it('has seven nights and a readable range', () => {
    expect(mealWeekDates('2026-10-26')).toEqual([
      '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01',
    ]);
    expect(mealWeekRangeLabel('2026-10-26')).toBe('Mon 26 Oct to Sun 1 Nov');
  });

  it('names this, next and last week relative to today', () => {
    expect(mealWeekName('2026-10-26', '2026-10-29')).toBe('This week');
    expect(mealWeekName('2026-11-02', '2026-10-29')).toBe('Next week');
    expect(mealWeekName('2026-10-19', '2026-10-29')).toBe('Last week');
    expect(mealWeekName('2026-11-09', '2026-10-29')).toBe('Mon 9 Nov to Sun 15 Nov');
  });
});

describe('mealEntriesByDate', () => {
  it('keeps the newest live dinner row per night on a server without several dishes', () => {
    const old = entry('2026-10-27', { id: 'a', recipe_id: 'curry', updated_at: '2026-10-27T09:00:00Z' });
    const newer = entry('2026-10-27', { id: 'b', label: 'Out', updated_at: '2026-10-27T11:00:00Z' });
    const gone = entry('2026-10-27', { id: 'c', recipe_id: 'pizza', updated_at: '2026-10-27T12:00:00Z', deleted: true });
    const lunch = entry('2026-10-27', { id: 'd', slot: 'lunch', updated_at: '2026-10-27T13:00:00Z' });
    const byDate = mealEntriesByDate([old, newer, gone, lunch], recipesById, 'dinner', false);
    expect(byDate.get('2026-10-27')?.id).toBe('b');
    expect(shadowedMealEntries([old, newer, gone, lunch], recipesById, '2026-10-27', 'dinner', false).map((e) => e.id)).toEqual(['a']);
  });

  it('shows the main first, recipes over a label, and a recipe added twice once', () => {
    const side = entry('2026-10-27', { id: 's', recipe_id: 'rice', role: 'side', position: 1 });
    const main = entry('2026-10-27', { id: 'm', recipe_id: 'curry', role: null, position: 0 });
    const dessert = entry('2026-10-27', { id: 'd', recipe_id: 'tart', role: 'dessert', position: 2 });
    const label = entry('2026-10-27', { id: 'l', label: 'Out', updated_at: '2026-10-27T12:00:00Z' });
    const twice = entry('2026-10-27', { id: 't', recipe_id: 'rice', role: 'side', position: 3 });
    const rows = [dessert, side, label, main, twice];
    expect(mealDishesByDate(rows, recipesById).get('2026-10-27')?.map((e) => e.id)).toEqual(['m', 's', 'd']);
    expect(mealEntriesByDate(rows, recipesById).get('2026-10-27')?.id).toBe('m');
    expect(shadowedMealEntries(rows, recipesById, '2026-10-27').map((e) => e.id).sort()).toEqual(['l', 't']);
  });

  it('keeps the newest label on a night without recipes', () => {
    const a = entry('2026-10-27', { id: 'a', label: 'Out', updated_at: '2026-10-27T09:00:00Z' });
    const b = entry('2026-10-27', { id: 'b', label: 'Leftovers', updated_at: '2026-10-27T11:00:00Z' });
    expect(mealDishesByDate([a, b], recipesById).get('2026-10-27')?.map((e) => e.id)).toEqual(['b']);
  });

  it('drops a label when the night has a recipe', () => {
    const e = buildMealPlanEntry({ groupId: 'g', date: '2026-10-27', recipeId: 'curry', label: 'Out', createdBy: 'u' });
    expect(e.label).toBeNull();
    expect(e.slot).toBe('dinner');
  });
});

// HOUP-1146: the night kept its cook and said "Pick a dinner", and the next dish on it became a side.
describe('a night whose recipe was deleted', () => {
  const night = '2026-10-27';
  const gone = entry(night, { id: 'x', recipe_id: 'gone', role: 'main', position: 0, cook_user_id: 'noa' });
  const side = entry(night, { id: 's', recipe_id: 'rice', role: 'side', position: 1 });

  it('is free again, and the next dish is its main', () => {
    expect(mealDishesByDate([gone], recipesById).has(night)).toBe(false);
    expect(nextDishRole(mealDishesByDate([gone], recipesById).get(night) ?? [])).toBe('main');
    expect(mealDishesByDate([gone, side], recipesById).get(night)?.map((e) => e.id)).toEqual(['s']);
    const plan = planMealNight([gone], recipesById, night, { recipeId: 'pizza', add: true, role: null, removeRecipeId: null, label: null, clear: false });
    expect('error' in plan ? null : plan.inserts).toEqual([{ recipeId: 'pizza', label: null, role: 'main', position: 0 }]);
  });

  it('shows a label planned instead', () => {
    expect(mealDishesByDate([gone, entry(night, { id: 'l', label: 'Out' })], recipesById).get(night)?.map((e) => e.id)).toEqual(['l']);
  });

  it('keeps its row, so a recipe that comes back has its night again', () => {
    expect(shadowedMealEntries([gone, side], recipesById, night)).toEqual([]);
    expect(mealDishesByDate([gone], new Set(['gone'])).get(night)?.map((e) => e.id)).toEqual(['x']);
  });
});

describe('several dishes', () => {
  const main = entry('2026-10-27', { id: 'm', recipe_id: 'curry', role: 'main', position: 0 });
  const side = entry('2026-10-27', { id: 's', recipe_id: 'rice', role: 'side', position: 1 });
  const salad2 = entry('2026-10-27', { id: 'g', recipe_id: 'salad', role: 'side', position: 2 });
  const sweet = entry('2026-10-27', { id: 't', recipe_id: 'tart', role: 'dessert', position: 3 });

  it('names the night by its main and what comes with it', () => {
    expect(dishesTitle([main], recipesById)).toBe('Thai green curry');
    expect(dishesTitle([main, side], recipesById)).toBe('Thai green curry + Jasmine rice');
    expect(dishesTitle([main, side, salad2], recipesById)).toBe('Thai green curry + 2 sides');
    expect(dishesTitle([main, side, sweet], recipesById)).toBe('Thai green curry + 2 more');
    expect(dishesTitle([entry('2026-10-27', { label: 'Out' })], recipesById)).toBeNull();
  });

  it('times the night by its longest dish', () => {
    expect(dishesMinutes([main, side, sweet], recipesById)).toBe(75);
    expect(dishesMinutes([entry('2026-10-27', { label: 'Out' })], recipesById)).toBeNull();
  });

  it('adds a main to an empty night, then sides after the last dish', () => {
    expect(nextDishRole([])).toBe('main');
    expect(nextDishRole([side])).toBe('main');
    expect(nextDishRole([main, side])).toBe('side');
    expect(nextDishPosition([main, side])).toBe(2);
  });

  it('plans set_meal edits as row writes', () => {
    const base = { recipeId: null, add: false, role: null, removeRecipeId: null, label: null, clear: false };
    const rows = [main, side];

    const added = planMealNight(rows, recipesById, '2026-10-27', { ...base, recipeId: 'salad', add: true });
    expect('error' in added ? null : added.inserts).toEqual([{ recipeId: 'salad', label: null, role: 'side', position: 2 }]);

    const swapped = planMealNight(rows, recipesById, '2026-10-27', { ...base, recipeId: 'pizza' });
    expect('error' in swapped ? null : [...swapped.updates]).toEqual([['m', { recipe_id: 'pizza', label: null }]]);

    // The side becomes the main: its old row goes.
    const promoted = planMealNight(rows, recipesById, '2026-10-27', { ...base, recipeId: 'rice' });
    expect('error' in promoted ? null : promoted.remove).toEqual(['s']);

    const removedMain = planMealNight(rows, recipesById, '2026-10-27', { ...base, removeRecipeId: 'curry' });
    expect('error' in removedMain ? null : { remove: removedMain.remove, updates: [...removedMain.updates] }).toEqual({
      remove: ['m'],
      updates: [['s', { role: 'main' }]],
    });

    const out = planMealNight(rows, recipesById, '2026-10-27', { ...base, label: 'Out' });
    expect('error' in out ? null : { remove: out.remove, updates: [...out.updates], keep: out.keep }).toEqual({
      remove: ['s'],
      updates: [['m', { recipe_id: null, label: 'Out', role: null, position: 0 }]],
      keep: ['m'],
    });

    const cleared = planMealNight(rows, recipesById, '2026-10-27', { ...base, clear: true });
    expect('error' in cleared ? null : cleared.remove.sort()).toEqual(['m', 's']);

    const fresh = planMealNight([], recipesById, '2026-10-27', { ...base, recipeId: 'curry', add: true });
    expect('error' in fresh ? null : fresh.inserts).toEqual([{ recipeId: 'curry', label: null, role: 'main', position: 0 }]);

    expect(planMealNight(rows, recipesById, '2026-10-27', { ...base, removeRecipeId: 'pizza' })).toEqual({ error: 'That recipe is not on this night' });
    expect(planMealNight([], recipesById, '2026-10-27', base)).toEqual({ error: 'Pass recipe_id or label' });
  });
});

describe('formatMealMinutes', () => {
  it('reads as minutes, then hours', () => {
    expect(formatMealMinutes(35)).toBe('35 min');
    expect(formatMealMinutes(60)).toBe('1 h');
    expect(formatMealMinutes(70)).toBe('1 h 10 min');
    expect(formatMealMinutes(null)).toBeNull();
    expect(formatMealMinutes(0)).toBeNull();
  });
});

describe('weekShopping', () => {
  const ingredients = new Map([
    ['curry', [ing('curry', 'green curry paste'), ing('curry', 'chicken thighs', 'chicken'), ing('curry', 'rice')]],
    ['pizza', [ing('pizza', 'flour'), ing('pizza', 'rice'), ing('pizza', 'mozzarella')]],
  ]);

  it('counts what is on the list, skips what is in stock, and lists the rest once', () => {
    const shopping = weekShopping({
      entries: [entry('2026-10-27', { recipe_id: 'curry' }), entry('2026-10-30', { recipe_id: 'pizza' })],
      fromDate: '2026-10-27',
      recipesById,
      ingredientsByRecipe: ingredients,
      groceryItems: [grocery('chicken', 'needed'), grocery('rice', 'have'), grocery('Flour', 'bought')],
    });
    expect(shopping.onList).toBe(1);
    expect(shopping.missing.map((m) => m.key)).toEqual(['green curry paste', 'mozzarella']);
    expect(shopping.missing[1].recipe.id).toBe('pizza');
  });

  it('ignores nights before the start, deleted nights and labels', () => {
    const shopping = weekShopping({
      entries: [
        entry('2026-10-26', { recipe_id: 'curry' }),
        entry('2026-10-28', { recipe_id: 'pizza', deleted: true }),
        entry('2026-10-29', { label: 'Out' }),
      ],
      fromDate: '2026-10-27',
      recipesById,
      ingredientsByRecipe: ingredients,
      groceryItems: [],
    });
    expect(shopping).toEqual({ missing: [], onList: 0 });
  });
});

describe('weekShopping amounts', () => {
  const amount = (recipeId: string, name: string, quantity: number | null, unit: string | null) => ({ ...ing(recipeId, name), quantity, unit });
  const week = (lines: [string, RecipeIngredient[]][], nights: string[]) =>
    weekShopping({
      entries: nights.map((id, n) => entry(`2026-10-${27 + n}`, { recipe_id: id })),
      fromDate: '2026-10-27',
      recipesById,
      ingredientsByRecipe: new Map(lines),
      groceryItems: [],
    }).missing;

  it('two dishes that use the same thing ask for both amounts, under one name', () => {
    const [eggs, ...rest] = week([['curry', [amount('curry', 'egg', 2, null)]], ['pizza', [amount('pizza', 'eggs', 3, null)]]], ['curry', 'pizza']);
    expect(rest).toEqual([]);
    expect(eggs).toMatchObject({ quantity: 5, unit: null });
  });

  it('adds units that convert, and a dish planned twice twice', () => {
    const [flour] = week([['curry', [amount('curry', 'flour', 500, 'g')]], ['pizza', [amount('pizza', 'flour', 1, 'kg')]]], ['curry', 'pizza', 'pizza']);
    // One line per recipe and night: 500 g, and 1 kg on two nights.
    expect(flour).toMatchObject({ quantity: 2.5, unit: 'kg' });
  });

  it('amounts that do not add up stay in the note, each with its dish', () => {
    const [milk] = week([['curry', [amount('curry', 'milk', 2, 'cup')]], ['pizza', [amount('pizza', 'milk', 200, 'g')]]], ['curry', 'pizza']);
    expect(milk.quantity).toBeNull();
    expect(milk.note).toContain('2 cup for');
    expect(milk.note).toContain('200 g for');
  });

  it('the row it adds carries the amount, the note and the aisle quick add would pick', () => {
    const [eggs] = week([['curry', [amount('curry', 'egg', 2, null)]]], ['curry']);
    const row = missingIngredientItem({ ...eggs, recipeId: 'curry' }, { groupId: 'g', createdBy: null });
    expect(row).toMatchObject({ quantity: 2, status: 'needed', recipe_source_id: 'curry', aisle: groceryAisleFor('egg') });
    expect(row.aisle).not.toBe('other');
  });
});

describe('calendar hints', () => {
  const agenda = [
    { title: 'Viewing', date: '2026-10-29', time: '18:30' },
    { title: 'Dentist', date: '2026-10-28', time: '09:00' },
  ];

  it('suggests something quick on a busy evening', () => {
    expect(mealNightHint('2026-10-29', agenda, false)).toBe('Viewing at 6:30 PM, try something quick');
    expect(mealNightHint('2026-10-29', agenda, true)).toBe('Viewing at 6:30 PM');
  });

  it('says a free night is free, and says nothing for a daytime plan', () => {
    expect(mealNightHint('2026-10-31', agenda, false)).toBe('Free all day');
    expect(mealNightHint('2026-10-28', agenda, false)).toBeNull();
    expect(mealNightHint('2026-10-31', agenda, true)).toBeNull();
  });

  it('reads events in local time, all-day ones without a time', () => {
    const local = new Date(2026, 9, 29, 18, 30).toISOString();
    expect(
      agendaFromEvents([
        { title: 'Viewing', starts_at: local, is_all_day: false },
        { title: 'Away', starts_at: '2026-10-30T00:00:00Z', is_all_day: true },
        { title: 'Gone', starts_at: local, is_all_day: false, deleted: true },
        { title: 'Next week', starts_at: '2026-11-05T00:00:00Z', is_all_day: true },
      ], '2026-10-26', '2026-11-01'),
    ).toEqual([
      { title: 'Viewing', date: '2026-10-29', time: '18:30' },
      { title: 'Away', date: '2026-10-30', time: null },
    ]);
    expect(agendaFromEvents([{ title: 'Viewing', starts_at: '2026-10-29T07:30:00Z', is_all_day: false }], '2026-10-26', '2026-11-01', 'Australia/Sydney')).toEqual([
      { title: 'Viewing', date: '2026-10-29', time: '18:30' },
    ]);
  });

  it('puts an all-day event on its own date in any zone, and a trip on every night it covers', () => {
    // Saved by a Melbourne phone: local midnight, 13:00 UTC the day before.
    const xmas = { title: 'Christmas', starts_at: '2026-12-24T13:00:00Z', is_all_day: true };
    expect(agendaFromEvents([xmas], '2026-12-21', '2026-12-27', 'Australia/Melbourne')).toEqual([{ title: 'Christmas', date: '2026-12-25', time: null }]);
    const trip = { title: 'Trip', starts_at: '2026-12-19T00:00:00Z', ends_at: '2026-12-23T00:00:00Z', is_all_day: true };
    expect(agendaFromEvents([trip], '2026-12-21', '2026-12-27', 'America/New_York').map((a) => a.date)).toEqual(['2026-12-21', '2026-12-22']);
  });
});

describe('groceriesGoingOff', () => {
  it('uses the expiry date, else the shelf life from when it was got, soonest first', () => {
    const items = [
      grocery('spinach', 'have', { status_changed_at: '2026-10-24T00:00:00Z', shelf_life_days: 5 }),
      grocery('yoghurt', 'have', { expiry_date: '2026-10-28' }),
      grocery('rice', 'have', { expiry_date: '2027-06-01' }),
      grocery('milk', 'needed', { expiry_date: '2026-10-27' }),
      grocery('old ham', 'have', { expiry_date: '2026-10-20' }),
    ];
    expect(groceriesGoingOff(items, '2026-10-27')).toEqual([
      { name: 'yoghurt', daysLeft: 1 },
      { name: 'spinach', daysLeft: 2 },
    ]);
  });
});

describe('tonightLine', () => {
  it("names tonight's recipe with its time, or the night's label", () => {
    expect(tonightLine([entry('2026-10-27', { recipe_id: 'curry' })], recipesById, '2026-10-27')).toMatchObject({
      title: 'Tonight: Thai green curry',
      time: '35 min',
    });
    expect(tonightLine([entry('2026-10-27', { label: 'Out' })], recipesById, '2026-10-27')).toMatchObject({
      title: 'Tonight: Out',
      time: null,
    });
    expect(tonightLine([entry('2026-10-28', { recipe_id: 'curry' })], recipesById, '2026-10-27')).toBeNull();
    expect(
      tonightLine(
        [entry('2026-10-27', { recipe_id: 'curry', role: 'main' }), entry('2026-10-27', { recipe_id: 'tart', role: 'dessert', position: 1 })],
        recipesById,
        '2026-10-27',
      ),
    ).toMatchObject({ title: 'Tonight: Thai green curry + Lemon tart', time: '1 h 15 min' });
    expect(tonightLine([entry('2026-10-27', { recipe_id: 'deleted-recipe' })], recipesById, '2026-10-27')).toBeNull();
  });
});

describe('draft my week', () => {
  const week = mealWeekDates('2026-10-26');

  it('fills only the empty nights from today on', () => {
    const byDate = mealEntriesByDate([entry('2026-10-28', { recipe_id: 'curry' }), entry('2026-10-29', { recipe_id: 'gone' })], recipesById);
    expect(draftableNights(week, byDate, recipesById, '2026-10-27')).toEqual([
      '2026-10-27', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01',
    ]);
  });

  it('keeps real recipes on asked dates, and returns every date', () => {
    const dates = ['2026-10-27', '2026-10-28', '2026-10-29'];
    const nights = cleanMealDraft(
      {
        nights: [
          { date: '2026-10-27', recipe_id: 'curry', label: 'Out', reason: 'Uses the spinach — off Wed' },
          { date: '2026-10-28', recipe_id: 'made-up', label: 'Leftovers', reason: null },
          { date: '2026-10-27', recipe_id: 'pizza', label: null, reason: 'duplicate' },
          { date: '2026-11-20', recipe_id: 'pizza', label: null, reason: 'not asked' },
        ],
      },
      dates,
      new Set(['curry', 'pizza']),
    );
    expect(nights).toEqual([
      { date: '2026-10-27', recipe_id: 'curry', label: null, reason: 'Uses the spinach, off Wed' },
      { date: '2026-10-28', recipe_id: null, label: 'Leftovers', reason: null },
      { date: '2026-10-29', recipe_id: null, label: null, reason: null },
    ]);
    expect(cleanMealDraft('nonsense', dates, new Set())).toHaveLength(3);
  });

  it('tells the model the nights, the busy evenings and what goes off', () => {
    const prompt = mealDraftPrompt({
      dates: ['2026-10-29'],
      recipes: [{ id: 'curry', title: 'Thai green curry', minutes: 35, cuisines: ['thai'], ingredients: ['rice'] }],
      planned: [{ date: '2026-10-28', title: 'Homemade pizza' }],
      busy: [{ title: 'Viewing', date: '2026-10-29', time: '18:30' }],
      goingOff: [{ name: 'spinach', daysLeft: 2 }],
    });
    expect(prompt).toContain('2026-10-29 (Thu)');
    expect(prompt).toContain('Already planned: 2026-10-28 Homemade pizza');
    expect(prompt).toContain('Busy evenings: 2026-10-29 Viewing at 18:30');
    expect(prompt).toContain('Goes off soon: spinach (2 days)');
    expect(prompt).toContain('curry | Thai green curry | 35 | thai | rice');
  });
});

describe('cookName', () => {
  it('uses the first name, else the email', () => {
    const profiles = { u1: { email: 'guy@example.com', name: 'Guy Banda' }, u2: { email: 'tegan@example.com', name: null } };
    expect(cookName('u1', profiles)).toBe('Guy');
    expect(cookName('u2', profiles)).toBe('tegan');
    expect(cookName('gone', profiles)).toBeNull();
    expect(cookName(null, profiles)).toBeNull();
  });
});
