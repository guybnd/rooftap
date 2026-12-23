'use client';

// React glue for notification-ask.ts, shared by the phone sheet and the web
// dialog. The app passes this device's push state and a way to turn push on;
// the hook decides when the ask shows and keeps the answer on this device.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isDeviceOf, takePushBack } from './data/device-person';
import { getStoreEnvironment } from './data/store-environment';
import { todayISO } from './date-utils';
import { setLaunchSheetOpen, useLaunchSheetBusy } from './launch-sheets';
import { useModules } from './modules-store';
import {
  NOTIFY_ASK_KEY,
  nextNotifyAskRecord,
  notifyAskReasons,
  readNotifyAskRecord,
  shouldAskForNotifications,
  type NotifyAskReason,
  type NotifyAskRecord,
  type PushState,
} from './notification-ask';

function readRecord(): NotifyAskRecord | null {
  try {
    return readNotifyAskRecord(getStoreEnvironment().keyValue.getItem(NOTIFY_ASK_KEY));
  } catch {
    return null;
  }
}

function writeRecord(record: NotifyAskRecord): void {
  try {
    getStoreEnvironment().keyValue.setItem(NOTIFY_ASK_KEY, JSON.stringify(record));
  } catch {
    // Storage unavailable: worst case the ask shows again next launch.
  }
}

/** What the turn-on attempt came to. */
export type PushEnableResult = { ok: true } | { ok: false; blocked: boolean; message: string };

export interface UseNotificationAsk {
  open: boolean;
  reasons: NotifyAskReason[];
  busy: boolean;
  /** Why turning on failed, under the button; null when fine. */
  error: string | null;
  turnOn: () => Promise<void>;
  later: () => void;
}

/**
 * `ready` is the caller's "Home has painted, signed in, no first-run step is
 * up". `push` is this device's push state; `enable` asks the OS or browser and
 * registers this device. `person` is who is signed in: someone who had pushes
 * on here before they signed out gets them back without being asked again.
 */
export function useNotificationAsk(input: {
  ready: boolean;
  /** This device's push state. Read once for each person who signs in. */
  readPush: () => Promise<PushState>;
  person: string | null;
  enable: () => Promise<PushEnableResult>;
}): UseNotificationAsk {
  const { enabled, known } = useModules();
  const otherSheetUp = useLaunchSheetBusy();
  const [record, setRecord] = useState<NotifyAskRecord | null | undefined>(undefined);
  const [showing, setShowing] = useState(false);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setRecord(readRecord()), []);

  const { enable, person, ready, readPush } = input;
  // Another person on the same running app gets their own answer.
  const [push, setPush] = useState<{ person: string | null; state: PushState } | null>(null);
  // A sign-out turns push off, so the last answer is stale also for the same person.
  useEffect(() => setPush(null), [person]);
  const pushKnown = push?.person === person;
  useEffect(() => {
    if (!ready || pushKnown) return;
    let live = true;
    void readPush().then((state) => {
      if (!live) return;
      setPush({ person, state });
      // The server may have dropped this device since (signed out everywhere from
      // another one, or a changed address), and nothing here can tell: register again.
      if (state === 'on' && person && isDeviceOf(person)) void enable();
      setShowing(false);
      setClosed(false);
    });
    return () => {
      live = false;
    };
  }, [ready, pushKnown, person, readPush, enable]);

  useEffect(() => {
    if (showing || closed || record === undefined || !known || !ready || !push || !pushKnown || otherSheetUp) return;
    if (push.state === 'off' && person && takePushBack(person)) {
      setClosed(true);
      void enable();
      return;
    }
    if (shouldAskForNotifications({ push: push.state, record, today: todayISO() })) setShowing(true);
  }, [showing, closed, record, known, ready, push, pushKnown, otherSheetUp, person, enable]);

  const open = showing && !closed;
  useEffect(() => {
    setLaunchSheetOpen('notify-ask', open);
    return () => setLaunchSheetOpen('notify-ask', false);
  }, [open]);

  const answer = useCallback(
    (a: NotifyAskRecord['answer']) => {
      const next = nextNotifyAskRecord(record ?? null, a, todayISO());
      writeRecord(next);
      setRecord(next);
    },
    [record]
  );

  const turnOn = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await enable();
      // The OS prompt showed (or push is on): never ask again on this device.
      answer('asked');
      if (res.ok || res.blocked) setClosed(true);
      else setError(res.message);
    } finally {
      setBusy(false);
    }
  }, [enable, answer]);

  const later = useCallback(() => {
    answer('later');
    setClosed(true);
  }, [answer]);

  const reasons = useMemo(() => notifyAskReasons(enabled), [enabled]);

  return { open, reasons, busy, error, turnOn, later };
}
