'use client';

// Saving a person's settings, shared by both apps' settings panels and by
// every screen that remembers a choice. A panel shows a change at once and
// saves it behind it, so a save that failed must put the stored value back and
// say so: it used to look saved until the next reload.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveUserSettings, type UserSettingsPatch } from './module-settings';
import type { UserSettings } from './types';

export const SETTING_NOT_SAVED = "Couldn't save that setting. Try again";

let sayNotSaved: (message: string) => void = () => {};

/** Each app names its error toast here once, where it mounts its toasts. */
export function configureSettingNotSaved(say: (message: string) => void): void {
  sayNotSaved = say;
}

/** Saves part of the person's settings and says when it didn't work. False: put the stored value back on screen. */
export async function saveSetting(client: () => SupabaseClient, patch: UserSettingsPatch, options?: { userId?: string | null }): Promise<boolean> {
  let saved = false;
  try {
    saved = await saveUserSettings(client(), patch, options);
  } catch {
    // The phone has no client until it is signed in.
  }
  if (!saved) sayNotSaved(SETTING_NOT_SAVED);
  return saved;
}

export interface UserSettingSaver {
  /** The app's Supabase client. */
  client: () => SupabaseClient;
  /** Reloads the app's settings cache after a save. */
  refresh: () => unknown;
}

export interface SettingsSave {
  /**
   * Saves a patch, after `delay` ms when given (a wheel or a text field fires
   * on every step; the last one counts). Leaving the panel saves what waits.
   */
  save: (patch: UserSettingsPatch, delay?: number) => Promise<boolean>;
  /** Drops what waits: the field now holds something that can't be saved. */
  cancel: () => void;
  saving: boolean;
  /** Goes up with each failed save. List it with the stored value in the effect that fills the panel, so the stored value comes back. */
  failed: number;
}

/** The one way a panel saves settings: in order, checked, with the stored value back after a failure. */
export function useSettingsSave(saver: UserSettingSaver): SettingsSave {
  const app = useRef(saver);
  app.current = saver;
  const [sending, setSending] = useState(0);
  const [failed, setFailed] = useState(0);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  /** Saved, but the app's cache hasn't been reloaded since. */
  const unread = useRef(false);
  const waiting = useRef<{ patch: UserSettingsPatch; timer: ReturnType<typeof setTimeout>; done: (saved: boolean | Promise<boolean>) => void } | null>(null);

  const send = useCallback(async (patch: UserSettingsPatch): Promise<boolean> => {
    setSending((n) => n + 1);
    // One at a time, or two quick changes of one setting can land the wrong way round.
    const mine = last.current.then(() => saveSetting(app.current.client, patch));
    last.current = mine;
    const saved = await mine;
    if (saved) unread.current = true;
    // With a later change still on its way, its own refresh brings both.
    if (last.current === mine && unread.current) {
      unread.current = false;
      try {
        await app.current.refresh();
      } catch {
        // Saved; the cache catches up on its next refresh.
      }
    }
    if (!saved) setFailed((n) => n + 1);
    setSending((n) => n - 1);
    return saved;
  }, []);

  const flush = useCallback(() => {
    const w = waiting.current;
    if (!w) return;
    waiting.current = null;
    clearTimeout(w.timer);
    w.done(send(w.patch));
  }, [send]);

  const cancel = useCallback(() => {
    const w = waiting.current;
    if (!w) return;
    waiting.current = null;
    clearTimeout(w.timer);
    w.done(false);
  }, []);

  const save = useCallback(
    (patch: UserSettingsPatch, delay = 0): Promise<boolean> => {
      if (!delay) {
        // What waits was changed first, so it goes first.
        flush();
        return send(patch);
      }
      const before = waiting.current;
      if (before) clearTimeout(before.timer);
      return new Promise((done) => {
        waiting.current = {
          patch: { ...before?.patch, ...patch },
          timer: setTimeout(flush, delay),
          done: (saved) => {
            before?.done(saved);
            done(saved);
          },
        };
      });
    },
    [flush, send],
  );

  useEffect(() => flush, [flush]);

  return { save, cancel, saving: sending > 0, failed };
}

/**
 * A user_settings column as local state: `stored` is what the cache holds,
 * `set` shows the new value now and saves it. `canSave` false (an older
 * server without the column) keeps the change for this visit only.
 */
export function useUserSetting<K extends keyof UserSettings>(
  key: K,
  stored: UserSettings[K] | undefined,
  canSave = true,
): [UserSettings[K] | undefined, (next: UserSettings[K]) => void] {
  const [value, setValue] = useState(stored);
  const { save, failed } = useSaveSettings();
  useEffect(() => setValue(stored), [stored, failed]);
  const set = useCallback(
    (next: UserSettings[K]) => {
      setValue(next);
      if (canSave) void save({ [key]: next } as UserSettingsPatch);
    },
    [key, save, canSave],
  );
  return [value, set];
}

/** Several columns at once: the settings with this person's own change on top until the app's cache has it, and the save. */
export function useSettingPatch(stored: UserSettings | null | undefined): [UserSettings | null | undefined, (patch: UserSettingsPatch) => void] {
  const [mine, setMine] = useState<UserSettingsPatch | null>(null);
  const { save, failed } = useSaveSettings();
  useEffect(() => setMine(null), [stored, failed]);
  const set = useCallback(
    (patch: UserSettingsPatch) => {
      setMine((before) => ({ ...before, ...patch }));
      void save(patch);
    },
    [save],
  );
  const settings = useMemo(() => (stored && mine ? ({ ...stored, ...mine } as UserSettings) : stored), [stored, mine]);
  return [settings, set];
}

let useApp = (): UserSettingSaver => {
  throw new Error('Name the app with configureSettingsApp first');
};

/** Each app names its client and its settings cache here once, next to its toast. */
export function configureSettingsApp(hook: () => UserSettingSaver): void {
  useApp = hook;
}

/** useSettingsSave for the running app: the way a panel saves settings. */
export function useSaveSettings(): SettingsSave {
  return useSettingsSave(useApp());
}
