// The one-time "Turn on notifications" ask after sign-in (Guy, 2026-12-07:
// new people never found the switch in Settings, so they missed every push).
// Shared by the phone sheet and the web dialog: what it says, and whether
// this device should ask. Each app checks its own push state (Expo token on
// the phone, a Web Push subscription in the browser) and passes it in.
//
// The answer is kept per device. "Turn on" asks once. "Not now" asks once more
// after LATER_DAYS, then never: Settings > Notifications keeps the switch.

import { localPrefKey } from './local-prefs';
import type { ModuleId } from './modules';

export const NOTIFY_ASK_KEY = localPrefKey('notifications.ask');
export const NOTIFY_ASK_LATER_DAYS = 3;

/** This device's push state, as the app sees it. */
export type PushState =
  /** Still checking. */
  | 'unknown'
  /** Pushes reach this device. */
  | 'on'
  /** Off, and the OS or browser can still show its own prompt. */
  | 'off'
  /** Off, and the OS or browser will not prompt again (blocked in its settings). */
  | 'blocked'
  /** Push can't work here (no service worker, iPhone browser tab, no push project). */
  | 'unsupported';

export interface NotifyAskRecord {
  /** asked: the person turned it on or got the OS prompt. later: Not now. */
  answer: 'asked' | 'later';
  /** How many times "Not now" was pressed. */
  laters: number;
  /** ISO day of the last answer. */
  on: string;
}

export function readNotifyAskRecord(raw: string | null): NotifyAskRecord | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<NotifyAskRecord>;
    if (v.answer !== 'asked' && v.answer !== 'later') return null;
    return {
      answer: v.answer,
      laters: typeof v.laters === 'number' && v.laters > 0 ? Math.floor(v.laters) : v.answer === 'later' ? 1 : 0,
      on: typeof v.on === 'string' ? v.on : '1970-01-01',
    };
  } catch {
    return null;
  }
}

function daysBetween(fromISO: string, toISO: string): number {
  const a = Date.parse(`${fromISO.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toISO.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
  return Math.round((b - a) / 86_400_000);
}

/** Should this device show the ask now? */
export function shouldAskForNotifications(input: {
  push: PushState;
  record: NotifyAskRecord | null;
  today: string;
}): boolean {
  if (input.push !== 'off') return false;
  const { record } = input;
  if (!record) return true;
  if (record.answer === 'asked') return false;
  return record.laters < 2 && daysBetween(record.on, input.today) >= NOTIFY_ASK_LATER_DAYS;
}

export function nextNotifyAskRecord(
  prev: NotifyAskRecord | null,
  answer: NotifyAskRecord['answer'],
  today: string
): NotifyAskRecord {
  const laters = (prev?.laters ?? 0) + (answer === 'later' ? 1 : 0);
  return { answer, laters, on: today.slice(0, 10) };
}

export interface NotifyAskReason {
  module: ModuleId;
  title: string;
}

/** What pushes this home would get, for the tiles it has on. In this order, at most three. */
const REASONS: NotifyAskReason[] = [
  { module: 'household', title: 'When a task is yours or due' },
  { module: 'calendar', title: 'Event reminders and time to leave' },
  { module: 'bins', title: 'Bin night, the evening before' },
  { module: 'assistant', title: 'When Rooftap answers you' },
  { module: 'shopper', title: 'When a Scout search has picks' },
];

export function notifyAskReasons(enabled: ReadonlySet<string>, max = 3): NotifyAskReason[] {
  return REASONS.filter((r) => enabled.has(r.module)).slice(0, max);
}

export const NOTIFY_ASK_COPY = {
  label: 'Notifications',
  title: "Don't miss what's yours",
  body: 'Rooftap tells you when something needs you. You pick which ones in Settings.',
  fallbackReason: 'When something in your home needs you',
  turnOn: 'Turn on notifications',
  notNow: 'Not now',
  blocked: 'Notifications are blocked. Turn them on for Rooftap in your device settings.',
} as const;
