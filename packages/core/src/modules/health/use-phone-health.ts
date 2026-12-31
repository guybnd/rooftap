'use client';

// Health module: the sync from the phone's health store (phone-health.ts has
// its rules), and its page in Settings > Health: a switch per kind, the last
// update, Update now and Disconnect. What this phone reads is kept on the phone
// ('health.phone'); the rows go to the account, where only this person sees them.
//
// What the person turned on stays 'asked' until a sync read it, so a switch
// turned with no connection still brings everything back later.
//
// A sync needs the server, since only that knows what was deleted. Without a
// connection it waits: the phone's store still has it all the next time.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { appToast } from '../../app-toast';
import { syncStoreNow } from '../../data/create-group-store';
import { getStoreEnvironment } from '../../data/store-environment';
import { healthDays$, healthWorkouts$ } from '../../data/stores/health-stores';
import { todayISO } from '../../date-utils';
import { dialog } from '../../dialog-store';
import { errorText } from '../../error-text';
import { feel } from '../../feel';
import { useAppAwake, useAwakeInterval } from '../../hooks/use-awake-interval';
import { onLocalPrefsPersonChange, readLocalPrefJson, removeLocalPref, writeLocalPrefJson } from '../../local-prefs';
import { timeAgo } from '../../relative-time';
import type { SectionHue } from '../../section-hues';
import { keepMealsChoice, useMealsChoice } from './use-cooked-meal';
import { firstDay, PHONE_HEALTH_KINDS, planPhoneSync, type HealthOwner, type HeldHealth, type PhoneHealth, type PhoneHealthKind, type PhoneHealthStatus } from './phone-health';

interface Kept {
  on: PhoneHealthKind[];
  /** When it last read the phone, and for which household. */
  last: string | null;
  group: string | null;
  sent: string[];
  dropped: string[];
  /** Turned on by the person, and not read since. */
  asked: PhoneHealthKind[];
  /** The last Disconnect that a sync saw. */
  cut: string | null;
}

const NOTHING: Kept = { on: [], last: null, group: null, sent: [], dropped: [], asked: [], cut: null };
/** A sync that runs by itself waits this long after the last one. */
export const PHONE_HEALTH_EVERY_MS = 15 * 60_000;
/** After the app opens: the first page draws first. */
const SETTLE_MS = 5_000;

let kept: Kept | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
onLocalPrefsPersonChange(() => {
  kept = null;
  tell();
});

function readKept(): Kept {
  if (!kept) {
    const saved = readLocalPrefJson<Partial<Kept>>('health.phone');
    kept = { ...NOTHING, ...saved, on: PHONE_HEALTH_KINDS.filter((k) => saved?.on?.includes(k)) };
  }
  return kept;
}
function keep(next: Kept) {
  kept = next;
  if (next === NOTHING) removeLocalPref('health.phone');
  else writeLocalPrefJson('health.phone', next);
  tell();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const useKept = () => useSyncExternalStore(subscribe, readKept, () => NOTHING);

const failed = (error: { message: string } | null) => {
  if (error) throw error;
};

/** In every household of the person: rows move along with them. */
async function readHeld(userId: string, first: string): Promise<HeldHealth & { disconnected: string | null }> {
  const { supabase } = getStoreEnvironment();
  const [workouts, days, settings] = await Promise.all([
    supabase.from('health_workouts').select('id, day, started_at, kind, minutes, distance_m, source, deleted').eq('user_id', userId).gte('day', first),
    supabase.from('health_days').select('id, steps, sleep_minutes, deleted').eq('user_id', userId).gte('day', first),
    supabase.from('user_settings').select('health_disconnected_at').eq('user_id', userId).maybeSingle(),
  ]);
  failed(workouts.error);
  failed(days.error);
  failed(settings.error);
  return { workouts: workouts.data ?? [], days: days.data ?? [], disconnected: settings.data?.health_disconnected_at ?? null } as HeldHealth & { disconnected: string | null };
}

const pullStores = (groupId: string) => {
  syncStoreNow(healthWorkouts$(groupId));
  syncStoreNow(healthDays$(groupId));
};

async function syncOnce(phone: PhoneHealth, owner: HealthOwner): Promise<void> {
  const before = readKept();
  const allowed = await phone.granted();
  const kinds = before.on.filter((k) => allowed.includes(k));
  if (!kinds.length) throw new Error(`Rooftap has no access in ${phone.name} now.`);
  const first = firstDay(todayISO());
  const [y, m, d] = first.split('-').map(Number);
  const [reading, held] = await Promise.all([phone.read(kinds, new Date(y, m - 1, d)), readHeld(owner.userId, first)]);
  // Disconnected, or someone else signed in, while the phone was read: write nothing.
  if (!readKept().on.length || kept?.last !== before.last) return;
  const cut = held.disconnected;
  // Disconnected on the person's other phone since: this one stops too, or it would put it all back.
  if (!before.asked.length && before.last && cut && cut !== before.cut) {
    keep(NOTHING);
    throw new Error('Health data was disconnected on another phone.');
  }
  const plan = planPhoneSync({ owner, first, reading, held, sent: before.sent, dropped: before.dropped, revive: before.asked.includes('workouts') });
  const { supabase } = getStoreEnvironment();
  if (plan.workouts.length) failed((await supabase.from('health_workouts').upsert(plan.workouts)).error);
  if (plan.days.length) failed((await supabase.from('health_days').upsert(plan.days)).error);
  if (plan.gone.length) failed((await supabase.from('health_workouts').update({ deleted: true }).in('id', plan.gone)).error);
  // Disconnected while it was sent: Disconnect waits for this, and then deletes it.
  if (!readKept().on.length) return;
  keep({ ...readKept(), last: new Date().toISOString(), group: owner.groupId, sent: plan.sent, dropped: plan.dropped, asked: readKept().asked.filter((k) => !before.asked.includes(k)), cut });
  if (plan.workouts.length || plan.days.length || plan.gone.length) pullStores(owner.groupId);
}

let running: Promise<void> | null = null;

/** One at a time: a second ask waits for the first and then runs, so a kind turned on meanwhile is read too. */
export function syncPhoneHealth(phone: PhoneHealth, owner: HealthOwner): Promise<void> {
  const next = (running ?? Promise.resolve()).catch(() => {} /* its own caller says what failed */).then(() => syncOnce(phone, owner));
  running = next;
  const done = () => {
    if (running === next) running = null;
  };
  next.then(done, done);
  return next;
}

export interface PhoneHealthInput {
  /** The phone's gateway; null where there is none (the web, an iPhone, an app from before it). */
  phone: PhoneHealth | null;
  groupId: string | undefined;
  currentUserId: string | null | undefined;
  /** Recipes are on, so the page also has the switch for cooked meals. */
  meals?: boolean;
}

/** Mounted once in the phone app: reads the phone when the app opens and while it is open. */
export function usePhoneHealthSync({ phone, groupId, currentUserId }: PhoneHealthInput): void {
  const { on } = useKept();
  const awake = useAppAwake();
  const live = !!phone && !!groupId && !!currentUserId && on.length > 0;
  const run = () => {
    if (!live) return;
    const { last, group, asked } = readKept();
    if (!asked.length && group === groupId && last && Date.now() - Date.parse(last) < PHONE_HEALTH_EVERY_MS) return;
    if (!getStoreEnvironment().isOnline()) return;
    syncPhoneHealth(phone, { groupId, userId: currentUserId }).catch((err) => console.warn('phone health sync', errorText(err, 'failed')));
  };
  useAwakeInterval(run, PHONE_HEALTH_EVERY_MS / 3, live);
  useEffect(() => {
    if (!live || !awake) return;
    const timer = setTimeout(run, SETTLE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening of the app, household and person
  }, [live, awake, groupId, currentUserId]);
}

const ROWS: { id: PhoneHealthKind; label: string; hue: SectionHue }[] = [
  { id: 'workouts', label: 'Workouts', hue: 'mint' },
  { id: 'steps', label: 'Steps', hue: 'teal' },
  { id: 'sleep', label: 'Sleep', hue: 'orchid' },
];

/** "just now", "4 min ago", "3h ago". */
const agoText = (iso: string) => (timeAgo(iso) ?? '').toLowerCase().replace(/^(\d+)m ago$/, '$1 min ago');

/** Settings > Health > Health data. */
export function usePhoneHealthSettings({ phone, groupId, currentUserId, meals = false }: PhoneHealthInput) {
  const { on, last } = useKept();
  const mealsChoice = useMealsChoice();
  const awake = useAppAwake();
  const [status, setStatus] = useState<PhoneHealthStatus | null>(null);
  const [allowed, setAllowed] = useState<PhoneHealthKind[] | null>(null);
  const [mayAdd, setMayAdd] = useState(true);
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);

  // Asked again when the person comes back from the store's own page.
  useEffect(() => {
    if (!phone || !awake) return;
    let here = true;
    phone
      .status()
      .then(async (s) => {
        const now = s === 'ready' ? await phone.granted() : [];
        const add = s === 'ready' && (await phone.mayAddMeals());
        if (!here) return;
        setMayAdd(add);
        setStatus(s);
        setAllowed(now);
      })
      .catch(() => here && setStatus('missing'));
    return () => {
      here = false;
    };
  }, [phone, awake]);

  const sync = async () => {
    if (!phone || !groupId || !currentUserId) return;
    setBusy(true);
    try {
      await syncPhoneHealth(phone, { groupId, userId: currentUserId });
    } catch (err) {
      appToast.error(errorText(err, 'Could not read your health data.'));
    } finally {
      setBusy(false);
    }
  };

  const turn = async (kind: PhoneHealthKind, next: boolean) => {
    if (!phone) return;
    setRefused(false);
    if (!next) return keep({ ...readKept(), on: readKept().on.filter((k) => k !== kind), asked: readKept().asked.filter((k) => k !== kind) });
    try {
      const now = await phone.ask([kind]);
      setAllowed(now);
      if (!now.includes(kind)) return setRefused(true);
      keep({ ...readKept(), on: PHONE_HEALTH_KINDS.filter((k) => k === kind || readKept().on.includes(k)), asked: [...new Set([...readKept().asked, kind])] });
      feel('commit');
      await sync();
    } catch (err) {
      appToast.error(errorText(err, `Could not open ${phone.name}.`));
    }
  };

  const turnMeals = async (next: boolean) => {
    if (!phone) return;
    setRefused(false);
    if (!next) return keepMealsChoice(false);
    try {
      const may = await phone.askMeals();
      setMayAdd(may);
      if (!may) return setRefused(true);
      keepMealsChoice(true);
      feel('commit');
    } catch (err) {
      appToast.error(errorText(err, `Could not open ${phone.name}.`));
    }
  };

  const disconnect = async () => {
    const sure = await dialog.confirm({
      title: `Disconnect ${phone?.name}?`,
      message: `This deletes the workouts, steps and sleep that came from ${phone?.name} from your account, also from your other phones. Workouts you typed in stay.`,
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    if (!sure) return;
    setBusy(true);
    const before = readKept();
    // First, so a sync that is running or waits writes nothing more.
    keep(NOTHING);
    try {
      await running?.catch(() => {} /* its own caller says what failed */);
      failed((await getStoreEnvironment().supabase.rpc('health_disconnect')).error);
      keepMealsChoice(false);
      if (groupId) pullStores(groupId);
      appToast.success('Disconnected');
    } catch (err) {
      keep(before);
      appToast.error(errorText(err, 'Could not disconnect.'));
    } finally {
      setBusy(false);
    }
  };

  if (!phone || !status) return null;
  const readable = (k: PhoneHealthKind) => on.includes(k) && (!allowed || allowed.includes(k));
  const lost = (!!allowed && on.some((k) => !allowed.includes(k))) || (meals && mealsChoice === 'on' && !mayAdd);
  return {
    title: 'Health data',
    description: `From ${phone.name} on this phone. Only you see it.`,
    missing: status === 'missing' ? { note: `This phone needs ${phone.name} first.`, label: `Get ${phone.name}`, open: phone.open } : null,
    rows: ROWS.map((r) => ({ ...r, checked: readable(r.id), onChange: (next: boolean) => void turn(r.id, next) })),
    /** The one thing that goes the other way: a serving of what you cooked, into the phone's store. */
    meals: meals ? { label: 'Add meals I cook', checked: mealsChoice === 'on' && mayAdd, onChange: (next: boolean) => void turnMeals(next) } : null,
    /** Access was refused or taken back: Android asks only twice, and then only the store's own page can give it. */
    access: refused || lost ? { note: `${phone.name} does not let Rooftap do this.`, label: `Open ${phone.name}`, open: phone.open } : null,
    last: last ? `Last update: ${agoText(last)}` : null,
    busy,
    update: on.length ? () => void sync() : null,
    disconnect: on.length || last ? () => void disconnect() : null,
  };
}

export type PhoneHealthSettings = NonNullable<ReturnType<typeof usePhoneHealthSettings>>;
