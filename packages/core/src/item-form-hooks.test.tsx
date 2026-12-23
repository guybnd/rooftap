// @vitest-environment jsdom
// The add and edit sheets' logic, once for both apps: cost, grocery, Setup
// item, Home care job, Shopper item, Scout brief, document and ingredient.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CostItem, Document, DocumentLink, GroceryItem, RecipeIngredient } from './types';
import type { Car } from './modules/cars/cars';
import { useCarForm } from './modules/cars/use-car-form';
import { useCostForm } from './modules/costs/use-cost-form';
import { useDocumentForm } from './modules/documents/use-document-form';
import { buildLibraryMap } from './modules/groceries/item-library';
import { useGroceryItemForm } from './modules/groceries/use-grocery-item-form';
import { useCareJobForm } from './modules/home-care/use-care-job-form';
import { useIngredientForm } from './modules/recipes/use-ingredient-form';
import { useSetupItemForm } from './modules/setup/use-setup-item-form';
import { ShopperApiError } from './modules/shopper/shopper-api';
import { useScoutForm } from './modules/shopper/use-scout-form';
import { useWantForm } from './modules/shopper/use-want-form';

vi.mock('./modules-store', () => ({ useModules: () => ({ server: () => true, feature: () => true }) }));
vi.mock('./modules/costs/cost-categories', async (real) => ({ ...(await real<object>()), useCostCategoryChoices: () => ['other', 'utilities'] }));

const files = vi.hoisted(() => ({ patchRow: vi.fn(), link: vi.fn(async () => {}), unlink: vi.fn(async () => {}), remind: vi.fn(async () => null), now: [] as unknown[] }));
vi.mock('./data/stores/documents-store', () => ({ documents$: () => ({ peek: () => ({}) }) }));
vi.mock('./data/create-group-store', async (real) => ({ ...(await real<object>()), useStoreHelpers: () => ({ patchRow: files.patchRow }) }));
vi.mock('./data/use-rows', async (real) => ({ ...(await real<object>()), readableRows: () => files.now }));
vi.mock('./modules/documents/documents', async (real) => ({ ...(await real<object>()), linkDocument: files.link, unlinkDocument: files.unlink }));
vi.mock('./reminders', async (real) => ({ ...(await real<object>()), syncDocumentReminder: files.remind }));

// The store's copy of a row, when it changed after the sheet opened.
const store = vi.hoisted(() => ({ now: {} as Record<string, object> }));
vi.mock('./data/edited-row', async (real) => ({ ...(await real<object>()), liveRow: (_: unknown, row: { id: string }) => store.now[row.id] ?? row }));
beforeEach(() => void (store.now = {}));

const saves = () => ({ onSave: vi.fn(), onClose: vi.fn() });

describe('useCostForm', () => {
  const getClient = () => {
    throw new Error('offline');
  };

  it('saves a new cost with only a name, and marks it new for the store', () => {
    const s = saves();
    const { result } = renderHook(() => useCostForm({ open: true, groupId: 'g1', getClient, ...s }));
    act(() => result.current.submit());
    expect(s.onSave).not.toHaveBeenCalled();
    act(() => result.current.set({ name: ' Rates ' }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({ name: 'Rates', amount: 0, group_id: 'g1', created_at: null });
    expect(s.onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the old price and adds the new one from its date', () => {
    const s = saves();
    const item = { id: 'c1', group_id: 'g1', name: 'Power', amount: 9000, cadence: 'monthly', category: 'utilities', price_changes: [] } as unknown as CostItem;
    const { result } = renderHook(() => useCostForm({ open: true, item, groupId: 'g1', getClient, ...s }));
    act(() => result.current.set({ priceFrom: '2027-02-01', newPrice: 95 }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({ id: 'c1', amount: 9000, price_changes: [{ from: '2027-02-01', amount: 9500 }] });
  });
});

describe('useGroceryItemForm', () => {
  const base = { open: true, groupId: 'g1', currentUserId: 'me' };
  const milk = { id: 'i1', group_id: 'g1', name: 'Milk', aisle: 'dairy', status: 'needed', price_cents: 350, status_changed_at: 'before' } as unknown as GroceryItem;

  it('takes the unit of the aisle it moves to, until a unit is picked by hand', () => {
    const { result } = renderHook(() => useGroceryItemForm({ ...base, aisle: 'produce', aisleUnits: { produce: 'kg', dairy: 'L' }, ...saves() }));
    expect(result.current.form.unit).toBe('kg');
    act(() => result.current.setAisle('dairy'));
    expect(result.current.form.unit).toBe('L');
    act(() => result.current.set({ unit: 'box' }));
    act(() => result.current.setAisle('produce'));
    expect(result.current.form.unit).toBe('box');
  });

  // Without a price of its own, the list shows what the library learned (groceryPriceCents).
  it('an item that opens with its name filled in is saved with no price of its own', () => {
    const s = saves();
    const { result } = renderHook(() => useGroceryItemForm({ ...base, name: 'Olive oil', ...s }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({ name: 'Olive oil', price_cents: null });
  });

  const library = buildLibraryMap([{ item_name: 'Oat milk', typical_price_cents: 777, shelf_life_days: 9, aisle: null }]);
  const typeName = (form: { current: { setName: (name: string) => void } }, name: string) => {
    for (let n = 1; n <= name.length; n++) act(() => form.current.setName(name.slice(0, n)));
  };

  it('typed letter by letter, a name ends on its own price and shelf life, not those of a word on the way', () => {
    const { result } = renderHook(() => useGroceryItemForm({ ...base, library, ...saves() }));
    typeName(result, 'Oat milk');
    expect(result.current.form).toMatchObject({ name: 'Oat milk', price: 7.77, shelfLifeDays: 9 });
  });

  it('prices that land after the name was typed still fill in', () => {
    const { result, rerender } = renderHook((p: { library?: typeof library }) => useGroceryItemForm({ ...base, ...p, ...saves() }), { initialProps: {} });
    typeName(result, 'Oat milk');
    rerender({ library });
    expect(result.current.priceCents).toBe(777);
  });

  // The number fields call onChange when they are left, also with nothing typed.
  it('a price field that is only tapped and left still follows the name', () => {
    const { result } = renderHook(() => useGroceryItemForm({ ...base, library, ...saves() }));
    act(() => result.current.set({ price: result.current.form.price, shelfLifeDays: result.current.form.shelfLifeDays }));
    typeName(result, 'Oat mi');
    act(() => result.current.set({ price: result.current.form.price, shelfLifeDays: result.current.form.shelfLifeDays }));
    act(() => result.current.setName('Oat milk'));
    expect(result.current.form).toMatchObject({ price: 7.77, shelfLifeDays: 9 });
  });

  it('a price that was typed or cleared by hand stays, whatever the name becomes', () => {
    const s = saves();
    const { result } = renderHook(() => useGroceryItemForm({ ...base, library, ...s }));
    act(() => result.current.set({ price: 2 }));
    typeName(result, 'Oat milk');
    expect(result.current.priceCents).toBe(200);
    act(() => result.current.set({ price: null }));
    act(() => result.current.setName('Oat milk 1L'));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({ price_cents: null, shelf_life_days: 9 });
  });

  it('a cleared price is saved as no price', () => {
    const s = saves();
    const { result } = renderHook(() => useGroceryItemForm({ ...base, item: milk, ...s }));
    act(() => result.current.set({ price: null }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({ id: 'i1', price_cents: null, updated_by: 'me', status_changed_at: 'before' });
  });

  // HOUP-1146: + "Milk", Add as Grocery, opened the Milk at home and saved it as Have it: never on the list.
  it('an item added again opens as needed, and saving puts it back on the list', () => {
    const atHome = { ...milk, status: 'have', notes: 'full cream' } as GroceryItem;
    const s = saves();
    const { result } = renderHook(() => useGroceryItemForm({ ...base, item: atHome, need: true, ...s }));
    expect(result.current.form.status).toBe('needed');
    act(() => result.current.submit());
    const saved = s.onSave.mock.calls[0][0];
    expect(saved).toMatchObject({ id: 'i1', status: 'needed', notes: 'full cream', updated_by: 'me' });
    expect(saved.status_changed_at).not.toBe('before');
    // And it can still be put back to Have it before saving.
    act(() => result.current.set({ status: 'have' }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[1][0]).toMatchObject({ status: 'have', status_changed_at: 'before' });
  });

  it('starts again at each opening', () => {
    const { result, rerender } = renderHook((p: { open: boolean }) => useGroceryItemForm({ ...base, ...p, name: 'Eggs', ...saves() }), { initialProps: { open: true } });
    act(() => result.current.setName('Bread'));
    rerender({ open: false });
    rerender({ open: true });
    expect(result.current.form.name).toBe('Eggs');
  });
});

describe('useSetupItemForm', () => {
  it('needs a room too, and empties it when switching to a new one', () => {
    const s = saves();
    const { result } = renderHook(() => useSetupItemForm({ open: true, groupId: 'g1', rooms: ['Attic'], defaultRoom: 'Attic', ...s }));
    act(() => result.current.set({ name: 'Lamp' }));
    expect(result.current.canSubmit).toBe(true);
    act(() => result.current.setNewRoom(true));
    expect(result.current.canSubmit).toBe(false);
    act(() => result.current.set({ room: 'Shed' }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({ name: 'Lamp', room: 'Shed' });
    expect(s.onSave.mock.calls[0][0]).not.toHaveProperty('newRoom');
  });
});

describe('useCareJobForm', () => {
  it('a yearly job falls before a season, by hemisphere', () => {
    const { result } = renderHook(() =>
      useCareJobForm({ open: true, southern: true, rooms: [], groupMembers: [], memberProfiles: {}, ...saves() }),
    );
    act(() => result.current.setCadence('season'));
    expect(result.current.form).toMatchObject({ season_month: 11, every_n: 1, every_unit: 'year' });
    expect(result.current.monthOptions).toHaveLength(12);
    act(() => result.current.setCadence('interval'));
    act(() => result.current.setEvery('2000'));
    expect(result.current.form).toMatchObject({ season_month: null, every_n: 999 });
  });
});

describe('useWantForm', () => {
  it('reads the prices, and only a watched item can be marked bought', () => {
    const s = saves();
    const { result } = renderHook(() => useWantForm({ open: true, groupId: 'g1', currency: 'AUD', memberProfiles: {}, ...s }));
    expect(result.current.statusOptions.map((o) => o.value)).not.toContain('bought');
    act(() => result.current.set({ title: 'Kettle', target: '49.90' }));
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0]).toMatchObject([{ title: 'Kettle', target_cents: 4990, status: 'watching' }, true]);
  });
});

describe('useScoutForm', () => {
  const start = (startScout: () => Promise<never>, onStarted = vi.fn()) => ({
    onStarted,
    ...renderHook(() => useScoutForm({ open: true, currency: 'AUD', prefill: { text: 'A desk lamp', upTo: '80' }, startScout, onStarted })),
  });

  it('keeps one place on, and shows the search once it runs', async () => {
    const startScout = vi.fn(async () => ({}) as never);
    const { result, onStarted } = start(startScout);
    act(() => result.current.toggleWhere('nearby'));
    act(() => result.current.toggleWhere('online'));
    expect(result.current.form.where).toEqual(['online']);
    await act(async () => result.current.submit());
    expect(startScout.mock.calls[0]).toMatchObject([expect.any(String), { text: 'A desk lamp', budget_min_cents: null, budget_max_cents: 8000, where: ['online'] }, []]);
    expect(onStarted).toHaveBeenCalledTimes(1);
  });

  it('says when the household needs an AI key first', async () => {
    const { result, onStarted } = start(async () => Promise.reject(new ShopperApiError('Add a key.', 'ai_requires_plus', 402)));
    await act(async () => result.current.submit());
    expect([result.current.error, result.current.saving]).toEqual([{ message: 'Add a key.', needsKey: true }, false]);
    expect(onStarted).not.toHaveBeenCalled();
  });
});

describe('useDocumentForm', () => {
  const doc = { id: 'd1', group_id: 'g1', title: 'Lease', filename: 'lease.pdf', doc_type: 'lease_contract', tags: ['home'], expiry_date: null, metadata: {} } as unknown as Document;
  const links = [{ document_id: 'd1', entity_type: 'cost_item', entity_id: 'rent' }] as unknown as DocumentLink[];
  const costItems = [{ id: 'rent', name: 'Rent' }, { id: 'power', name: 'Power' }] as unknown as CostItem[];

  it('writes only what changed, and the links on save', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    files.now = [{ ...doc, tags: ['home', 'added elsewhere'] }];
    const { result } = renderHook(() =>
      useDocumentForm({ open: true, doc, docLinks: links, costItems, groupTags: [], getClient: () => ({}) as never, onSaved, onClose }),
    );
    expect(result.current.linkedCosts).toEqual([{ id: 'rent', name: 'Rent' }]);
    act(() => result.current.set({ expiry: '2027-06-30' }));
    act(() => result.current.unlinkCost('rent'));
    act(() => result.current.linkCost('power'));
    await act(async () => result.current.submit());
    expect(files.patchRow).toHaveBeenCalledWith('d1', { expiry_date: '2027-06-30' });
    expect(files.link.mock.calls).toMatchObject([[{ entityId: 'power' }]]);
    expect(files.unlink.mock.calls).toMatchObject([[{}, { entity_id: 'rent' }]]);
    expect(files.remind.mock.calls).toMatchObject([[{}, { name: 'Lease', expiryDate: '2027-06-30' }]]);
    expect([onSaved.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1]);
  });

  it('stays open and says so when a link is refused', async () => {
    files.link.mockRejectedValueOnce(new Error('offline'));
    const onClose = vi.fn();
    const { result } = renderHook(() =>
      useDocumentForm({ open: true, doc, docLinks: [], costItems, groupTags: [], getClient: () => ({}) as never, onSaved: vi.fn(), onClose }),
    );
    act(() => result.current.linkCost('power'));
    await act(async () => result.current.submit());
    expect([result.current.error, result.current.saving, onClose.mock.calls.length]).toEqual(['Could not save changes. Please try again.', false, 0]);
  });
});

describe('useIngredientForm', () => {
  const ingredient = { id: 'n1', name: 'full cream milk', item_name: 'Milk', quantity: 1, unit: 'L' } as unknown as RecipeIngredient;
  const milk = { id: 'i1', name: 'Milk', status: 'have', deleted: false } as unknown as GroceryItem;
  const open = (linked: boolean) => {
    const s = { onSaveIngredient: vi.fn(), onRemoveIngredient: vi.fn(), onClose: vi.fn(), onCreateGroceryItem: vi.fn() };
    const { onCreateGroceryItem, ...always } = s;
    const groceries = linked ? { onCreateGroceryItem, onToggleGroceryStatus: vi.fn() } : {};
    return { ...s, ...renderHook(() => useIngredientForm({ open: true, ingredient, groceryItems: [milk], allIngredients: [], ...always, ...groceries })) };
  };

  it('finds the item it stands for, and makes a new one', () => {
    const { result, onCreateGroceryItem } = open(true);
    expect(result.current.match?.id).toBe('i1');
    expect(result.current.candidates[0]).toMatchObject({ name: 'Milk', linked: true, status: { label: expect.any(String) } });
    act(() => result.current.set({ newName: ' Oat milk ', newStatus: 'have' }));
    act(() => result.current.createItem());
    expect(onCreateGroceryItem).toHaveBeenCalledWith({ name: 'Oat milk', quantity: null, unit: null, status: 'have' });
  });

  it('says nothing about the list when recipes and groceries are not linked', () => {
    const { result, onSaveIngredient, onClose } = open(false);
    expect([result.current.linksGroceries, result.current.match, result.current.candidates[0].status]).toEqual([false, null, null]);
    act(() => result.current.submit());
    expect(onSaveIngredient).toHaveBeenCalledWith({ name: 'full cream milk', quantity: 1, unit: 'L' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('an edit saves only what was changed in it', () => {
  const base = { open: true, groupId: 'g1', currentUserId: 'me' };

  // GROC-4: opened the milk to fix its amount, while someone else ticked it off and moved it.
  it('a grocery item someone else ticked off stays ticked off', () => {
    const s = saves();
    const milk = { id: 'i1', group_id: 'g1', name: 'Milk', aisle: 'dairy', status: 'needed', quantity: 1, price_cents: 350, status_changed_at: 'before', updated_by: 'them' } as unknown as GroceryItem;
    const { result } = renderHook(() => useGroceryItemForm({ ...base, item: milk, ...s }));
    act(() => result.current.set({ quantity: 2 }));
    store.now.i1 = { ...milk, status: 'have', aisle: 'other', status_changed_at: 'just now' };
    act(() => result.current.submit());
    expect(s.onSave).toHaveBeenCalledWith({ ...milk, quantity: 2, status: 'have', aisle: 'other', status_changed_at: 'just now', updated_by: 'me' });
  });

  it('a grocery item saved with nothing changed keeps who changed it last', () => {
    const s = saves();
    const milk = { id: 'i1', group_id: 'g1', name: 'Milk', aisle: 'dairy', status: 'needed', updated_by: 'them' } as unknown as GroceryItem;
    const { result } = renderHook(() => useGroceryItemForm({ ...base, item: milk, ...s }));
    act(() => result.current.submit());
    expect(s.onSave).toHaveBeenCalledWith(milk);
  });

  it('a cost keeps a price change someone else added', () => {
    const s = saves();
    const item = { id: 'c1', group_id: 'g1', name: 'Power', amount: 9000, cadence: 'monthly', category: 'utilities', price_changes: [] } as unknown as CostItem;
    const { result } = renderHook(() => useCostForm({ open: true, item, groupId: 'g1', getClient: () => { throw new Error('offline'); }, ...s }));
    act(() => result.current.set({ name: 'Electricity', priceFrom: '2027-06-01', newPrice: 99 }));
    store.now.c1 = { ...item, amount: 9500, price_changes: [{ from: '2027-02-01', amount: 9700 }] };
    act(() => result.current.submit());
    expect(s.onSave.mock.calls[0][0]).toMatchObject({
      name: 'Electricity',
      amount: 9500,
      price_changes: [{ from: '2027-02-01', amount: 9700 }, { from: '2027-06-01', amount: 9900 }],
    });
  });

  it('a car keeps the plate someone else added, and typing is not lost when the row changes', () => {
    const onSave = vi.fn();
    const car = { id: 'k1', group_id: 'g1', name: 'Mazda', plate: null } as Car;
    const hook = renderHook((p: { car: Car }) => useCarForm({ open: true, onSave, ...p }), { initialProps: { car } });
    act(() => hook.result.current.setName('Mazda CX-5'));
    store.now.k1 = { ...car, plate: 'ABC123' };
    hook.rerender({ car: store.now.k1 as Car });
    act(() => void hook.result.current.submit());
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: 'Mazda CX-5', plate: 'ABC123' });
  });
});
