// The phone's local prefs (local-prefs.ts, HOUP-865): the kv-store adapter and
// the one-time move of a UI flag out of SecureStore. The Legend kv-store and
// SecureStore are mocked with in-memory maps.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, string>();
const secure = new Map<string, string>();
const secureStore = {
  getItemAsync: vi.fn(async (k: string) => secure.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => void secure.set(k, v)),
  deleteItemAsync: vi.fn(async (k: string) => void secure.delete(k)),
};

vi.mock('expo-secure-store', () => secureStore);
// The Legend environment pulls in React Native; stand in its kv-store.
vi.mock('./legend/environment', () => ({
  nativeStoreEnvironment: {
    keyValue: {
      getItem: (key: string) => kv.get(key) ?? null,
      setItem: (key: string, value: string) => void kv.set(key, value),
      removeItem: (key: string) => void kv.delete(key),
      keys: () => [...kv.keys()],
    },
  },
}));

const prefs = await import('./local-prefs');
const { settleLocalPrefs } = await import('@homeup/core');

beforeEach(() => {
  kv.clear();
  secure.clear();
  vi.clearAllMocks();
});

describe('phone local prefs', () => {
  it('reads, writes and removes through the kv-store', () => {
    prefs.writeLocalPref('groceries.show', 'have');
    expect(kv.get('homeup-grocery-show')).toBe('have');
    expect(prefs.readLocalPref('groceries.show')).toBe('have');
    prefs.removeLocalPref('groceries.show');
    expect(kv.has('homeup-grocery-show')).toBe(false);
  });

  it('puts one person\'s choices away when someone else signs in on the phone', () => {
    settleLocalPrefs('ann', null);
    prefs.writeLocalPref('groceries.show', 'have');
    kv.set('homeup-home-hidden-events', '["e1"]');
    settleLocalPrefs('kim', null);
    expect(prefs.readLocalPref('groceries.show')).toBeNull();
    expect(kv.has('homeup-home-hidden-events')).toBe(false);
    settleLocalPrefs('ann', null);
    expect(prefs.readLocalPref('groceries.show')).toBe('have');
    expect(kv.get('homeup-home-hidden-events')).toBe('["e1"]');
  });

  it('moves a flag out of SecureStore once, then deletes it there', async () => {
    secure.set('groceries_swipe_hint_dismissed', '1');
    await expect(prefs.migrateFromSecureStore('groceries.swipeHintDismissed')).resolves.toBe('1');
    expect(kv.get('groceries_swipe_hint_dismissed')).toBe('1');
    expect(secure.has('groceries_swipe_hint_dismissed')).toBe(false);
  });

  it('leaves SecureStore alone on the second run', async () => {
    secure.set('tasks_date_display_mode', 'absolute');
    await prefs.migrateFromSecureStore('tasks.dateDisplay');
    vi.clearAllMocks();
    await expect(prefs.migrateFromSecureStore('tasks.dateDisplay')).resolves.toBe('absolute');
    expect(secureStore.getItemAsync).not.toHaveBeenCalled();
    expect(secureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('answers the fallback when neither store has the flag', async () => {
    await expect(prefs.migrateFromSecureStore('home.skyRibbonOpen')).resolves.toBe('0');
    expect(secureStore.deleteItemAsync).not.toHaveBeenCalled();
  });
});
