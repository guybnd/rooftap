'use client';

// A dashboard screen's panels for this person (screen-panels.ts): what to
// draw, in their order, and the changes the Panels sheet makes. `save` stores
// the choice; servers before 'screen-panels' pass null and the change lasts
// until the screen closes. A save that failed (false) brings the stored
// choice back.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { arrangePanels, movePanel, readScreenPanels, togglePanel, type PanelPref, type ScreenPanel, type ScreenPanelsPrefs } from './screen-panels';
import { useModules } from './modules-store';
import { useSaveUserSettings, type UserSettingSaver } from './use-user-setting';

export function useScreenPanels(
  screen: string,
  panels: readonly ScreenPanel[],
  stored: unknown,
  save: ((next: ScreenPanelsPrefs) => Promise<boolean>) | null,
) {
  const [all, setAll] = useState<ScreenPanelsPrefs>(() => readScreenPanels(stored));
  useEffect(() => {
    if (stored) setAll(readScreenPanels(stored));
  }, [stored]);
  const storedNow = useRef(stored);
  storedNow.current = stored;
  const pref = all[screen];
  const arranged = useMemo(() => arrangePanels(panels, pref), [panels, pref]);
  const update = useCallback(
    (next: PanelPref) => {
      setAll((cur) => {
        const merged = { ...cur, [screen]: next };
        void save?.(merged).then((saved) => {
          if (!saved) setAll(readScreenPanels(storedNow.current));
        });
        return merged;
      });
    },
    [screen, save],
  );
  const shown = useCallback((id: string) => arranged.find((p) => p.id === id)?.shown ?? true, [arranged]);
  return {
    arranged,
    shown,
    toggle: (id: string) => update(togglePanel(panels, pref, id)),
    move: (id: string, step: -1 | 1) => update(movePanel(panels, pref, id, step)),
    reset: () => update({}),
  };
}

/**
 * A screen's panels kept with the account, and its "Choose panels" sheet. A
 * server without the column keeps a change for this visit only.
 */
export function useSavedScreenPanels(screen: string, panels: readonly ScreenPanel[], stored: unknown, saver: UserSettingSaver) {
  const [open, setOpen] = useState(false);
  const canSave = useModules().server('screen-panels');
  const save = useSaveUserSettings(saver);
  const keep = useCallback((next: ScreenPanelsPrefs) => save({ screen_panels: next }), [save]);
  const api = useScreenPanels(screen, panels, stored, canSave ? keep : null);
  return { panels: api, sheet: { open, onOpenChange: setOpen, panels: api }, choose: () => setOpen(true) };
}

export type ScreenPanelsApi = ReturnType<typeof useScreenPanels>;
