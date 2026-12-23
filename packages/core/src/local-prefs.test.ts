// Device-only preferences (local-prefs.ts, HOUP-865): the registry, reads with
// fallbacks, dynamic keys, storage errors, and the one-time move out of an
// older store (the phone's SecureStore).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCAL_PREFS,
  configureLocalPrefs,
  dropOldLocalPrefCopy,
  localPrefKey,
  migrateLocalPref,
  readLocalPref,
  onLocalPrefsPersonChange,
  readLocalPrefJson,
  removeLocalPref,
  settleLocalPrefs,
  writeLocalPref,
  writeLocalPrefJson,
  type LocalPrefName,
  type LocalPrefsAdapter,
} from './local-prefs';

function memoryStore(): LocalPrefsAdapter & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    keys: () => [...map.keys()],
  };
}

function oldStore(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    get: vi.fn(async (k: string) => map.get(k) ?? null),
    remove: vi.fn(async (k: string) => void map.delete(k)),
  };
}

let store: ReturnType<typeof memoryStore>;
beforeEach(() => {
  store = memoryStore();
  configureLocalPrefs(store);
});
afterEach(() => configureLocalPrefs(null));

describe('LOCAL_PREFS registry', () => {
  it('gives every preference its own storage key and a purpose', () => {
    const keys = Object.values(LOCAL_PREFS).map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const spec of Object.values(LOCAL_PREFS)) expect(spec.purpose.length).toBeGreaterThan(0);
  });

  it('keeps the storage keys devices already hold', () => {
    expect(localPrefKey('theme.preference')).toBe('homeup-theme-pref');
    expect(localPrefKey('groceries.show')).toBe('homeup-grocery-show');
    expect(localPrefKey('tasks.countdownDismissed')).toBe('tasks_countdown_dismissed');
  });

  it('throws on a name that is not declared', () => {
    expect(() => localPrefKey('nope.never' as LocalPrefName)).toThrow(/Declare it in LOCAL_PREFS/);
  });

  it('appends the suffix to a dynamic key and needs one', () => {
    expect(localPrefKey('hints.seen', 'swipe')).toBe('rooftap.hint-seen.swipe');
    expect(() => localPrefKey('hints.seen')).toThrow(/needs a suffix/);
  });
});

describe('read and write', () => {
  it('reads back what it wrote, and the fallback when nothing is kept', () => {
    expect(readLocalPref('sounds.on')).toBe('on');
    expect(readLocalPref('care.mode')).toBeNull();
    writeLocalPref('care.mode', 'calendar');
    expect(readLocalPref('care.mode')).toBe('calendar');
    removeLocalPref('care.mode');
    expect(readLocalPref('care.mode')).toBeNull();
  });

  it('round-trips JSON and answers null for a value that does not parse', () => {
    writeLocalPrefJson('sections.order', ['tasks', 'groceries']);
    expect(readLocalPrefJson<string[]>('sections.order')).toEqual(['tasks', 'groceries']);
    store.map.set(localPrefKey('sections.order'), '{oops');
    expect(readLocalPrefJson('sections.order')).toBeNull();
  });

  it('gives fallbacks and swallows errors when storage throws', () => {
    configureLocalPrefs({
      getItem: () => { throw new Error('off'); },
      setItem: () => { throw new Error('full'); },
      removeItem: () => { throw new Error('off'); },
      keys: () => { throw new Error('off'); },
    });
    expect(readLocalPref('home.skyRibbonOpen')).toBe('0');
    expect(() => writeLocalPref('care.mode', 'list')).not.toThrow();
    expect(() => removeLocalPref('care.mode')).not.toThrow();
    expect(() => settleLocalPrefs('kim', 'ann')).not.toThrow();
  });

  it('reads the fallback and writes nothing before an app plugs in a store', () => {
    configureLocalPrefs(null);
    expect(readLocalPref('sounds.on')).toBe('on');
    expect(() => writeLocalPref('care.mode', 'list')).not.toThrow();
  });
});

describe('migrateLocalPref', () => {
  it('copies the old value, then deletes the old key', async () => {
    const old = oldStore({ tasks_date_display_mode: 'absolute' });
    await expect(migrateLocalPref('tasks.dateDisplay', old)).resolves.toBe('absolute');
    expect(readLocalPref('tasks.dateDisplay')).toBe('absolute');
    expect(old.map.has('tasks_date_display_mode')).toBe(false);
  });

  it('is a no-op on a second run', async () => {
    const old = oldStore({ tasks_date_display_mode: 'absolute' });
    await migrateLocalPref('tasks.dateDisplay', old);
    old.get.mockClear();
    old.remove.mockClear();
    await expect(migrateLocalPref('tasks.dateDisplay', old)).resolves.toBe('absolute');
    expect(old.get).not.toHaveBeenCalled();
    expect(old.remove).not.toHaveBeenCalled();
  });

  it('keeps the value already here and leaves the old store alone', async () => {
    writeLocalPref('groceries.show', 'all');
    const old = oldStore({ 'homeup-grocery-show': 'need' });
    await expect(migrateLocalPref('groceries.show', old)).resolves.toBe('all');
    expect(old.map.get('homeup-grocery-show')).toBe('need');
  });

  it('answers the fallback when neither store has a value', async () => {
    const old = oldStore({});
    await expect(migrateLocalPref('home.skyRibbonOpen', old)).resolves.toBe('0');
    expect(old.remove).not.toHaveBeenCalled();
  });

  it('reads an old key under another name', async () => {
    const old = oldStore({ legacy_key: 'x' });
    await expect(migrateLocalPref('care.mode', old, 'legacy_key')).resolves.toBe('x');
    expect(readLocalPref('care.mode')).toBe('x');
    expect(old.map.has('legacy_key')).toBe(false);
  });

  it('keeps the old key when the copy cannot be written', async () => {
    configureLocalPrefs({ getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {}, keys: () => [] });
    const old = oldStore({ tasks_countdown_dismissed: '2026-12-01' });
    await expect(migrateLocalPref('tasks.countdownDismissed', old)).resolves.toBe('2026-12-01');
    expect(old.remove).not.toHaveBeenCalled();
  });

  it('answers the fallback when the old store throws', async () => {
    const old = { get: vi.fn(async () => { throw new Error('locked'); }), remove: vi.fn(async () => {}) };
    await expect(migrateLocalPref('home.skyRibbonOpen', old)).resolves.toBe('0');
    expect(old.remove).not.toHaveBeenCalled();
  });
});

describe('dropOldLocalPrefCopy', () => {
  it('deletes the old copy once, then never calls the old store again', async () => {
    writeLocalPref('theme.preference', 'ember:dark');
    const remove = vi.fn(async () => {});
    await dropOldLocalPrefCopy('theme.preference', remove);
    await dropOldLocalPrefCopy('theme.preference', remove);
    await dropOldLocalPrefCopy('theme.preference', remove);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('homeup-theme-pref');
  });

  it('does nothing while local prefs do not hold the preference', async () => {
    const remove = vi.fn(async () => {});
    await dropOldLocalPrefCopy('theme.preference', remove);
    expect(remove).not.toHaveBeenCalled();
  });

  it('tries again on the next run when the delete fails', async () => {
    writeLocalPref('theme.preference', 'ember:dark');
    const remove = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(undefined);
    await dropOldLocalPrefCopy('theme.preference', remove);
    await dropOldLocalPrefCopy('theme.preference', remove);
    await dropOldLocalPrefCopy('theme.preference', remove);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it('records each preference on its own, with the old key passed', async () => {
    writeLocalPref('theme.preference', 'ember:dark');
    writeLocalPref('care.mode', 'list');
    const remove = vi.fn(async () => {});
    await dropOldLocalPrefCopy('theme.preference', remove);
    await dropOldLocalPrefCopy('care.mode', remove, 'legacy_key');
    expect(remove.mock.calls).toEqual([['homeup-theme-pref'], ['legacy_key']]);
  });
});

describe('a second person on the same device', () => {
  /** Every value of a kind, so a preference added later is covered too. */
  const valuesOf = (of: 'device' | 'person' | 'copy') =>
    Object.entries(LOCAL_PREFS as Record<string, { key: string; of: string; dynamic?: true }>)
      .filter(([name, spec]) => spec.of === of && name !== 'localPrefs.person')
      .map(([, spec]) => (spec.dynamic ? `${spec.key}x` : spec.key));
  const fill = () => {
    for (const of of ['device', 'person', 'copy'] as const) for (const key of valuesOf(of)) store.map.set(key, `ann ${key}`);
  };
  const shown = (of: 'device' | 'person' | 'copy') => valuesOf(of).filter((key) => store.map.has(key));

  it('starts with none of the last person\'s choices after a sign-out, and keeps what belongs to the device', () => {
    settleLocalPrefs('ann', null);
    fill();
    settleLocalPrefs(null, 'ann');
    settleLocalPrefs('kim', null);
    expect(shown('person')).toEqual([]);
    expect(shown('copy')).toEqual([]);
    expect(shown('device')).toEqual(valuesOf('device'));
  });

  it('keeps what was put away at the sign-out over a value left behind after it', () => {
    settleLocalPrefs('ann', null);
    writeLocalPref('care.mode', 'calendar');
    settleLocalPrefs(null, 'ann');
    writeLocalPref('care.mode', 'list'); // a screen still up after the sign-out
    settleLocalPrefs('kim', 'ann');
    expect(readLocalPref('care.mode')).toBeNull();
    settleLocalPrefs('ann', 'kim');
    expect(readLocalPref('care.mode')).toBe('calendar');
  });

  it.each([2, 3, 4, 5, 6])('gives nobody another person\'s choices when storage fails at write %i of a swap', (failAt) => {
    const kim = { 'care.mode': 'kim list', 'desktop.layout': 'kim bar', 'tasks.dateDisplay': 'kim exact' } as const;
    const ann = { 'care.mode': 'ann list', 'desktop.layout': 'ann bar', 'tasks.dateDisplay': 'ann exact' } as const;
    const names = Object.keys(ann) as (keyof typeof ann)[];
    settleLocalPrefs('kim', null);
    for (const name of names) writeLocalPref(name, kim[name]);
    settleLocalPrefs(null, 'kim');
    // Ann's are in place on a device that never noted whose they are.
    for (const name of names) writeLocalPref(name, ann[name]);

    let writes = 0;
    configureLocalPrefs({
      ...store,
      setItem: (k, v) => {
        if (++writes === failAt) throw new Error('full');
        store.setItem(k, v);
      },
    });
    settleLocalPrefs('kim', 'ann');
    configureLocalPrefs(store);
    // By now the device says it was Kim's.
    settleLocalPrefs('kim', 'kim');
    expect(Object.fromEntries(names.map((n) => [n, readLocalPref(n)]))).toEqual(kim);
    settleLocalPrefs('ann', 'kim');
    expect(Object.fromEntries(names.map((n) => [n, readLocalPref(n)]))).toEqual(ann);
  });

  it('gives each person their own choices back when they return', () => {
    settleLocalPrefs('ann', null);
    fill();
    settleLocalPrefs(null, 'ann');
    settleLocalPrefs('kim', null);
    writeLocalPref('care.mode', 'calendar');
    settleLocalPrefs('ann', null); // Kim's session ended without a sign-out
    expect(readLocalPref('care.mode')).toBe(`ann ${localPrefKey('care.mode')}`);
    expect(shown('person')).toEqual(valuesOf('person'));
    settleLocalPrefs('kim', null);
    expect(shown('person')).toEqual([localPrefKey('care.mode')]);
    expect(readLocalPref('care.mode')).toBe('calendar');
  });

  it('knows whose they are on a device that kept them before it noted a person', () => {
    fill();
    settleLocalPrefs('kim', 'ann');
    expect(shown('person')).toEqual([]);
  });

  it('leaves them alone for the same person, and tells who holds one in memory only on a change', () => {
    const changed = vi.fn();
    const stop = onLocalPrefsPersonChange(changed);
    fill();
    settleLocalPrefs('ann', 'ann');
    settleLocalPrefs('ann', null);
    expect(shown('person')).toEqual(valuesOf('person'));
    expect(shown('copy')).toEqual(valuesOf('copy'));
    expect(changed).not.toHaveBeenCalled();
    settleLocalPrefs('kim', null);
    expect(changed).toHaveBeenCalledOnce();
    stop();
  });

  it('never loses a person\'s choices to a second sign-out', () => {
    settleLocalPrefs('ann', null);
    fill();
    settleLocalPrefs(null, 'ann');
    settleLocalPrefs(null, 'ann');
    settleLocalPrefs('ann', 'ann');
    expect(shown('person')).toEqual(valuesOf('person'));
  });
});
