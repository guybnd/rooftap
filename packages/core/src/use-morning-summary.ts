'use client';

// Settings > Notifications > Morning summary on both apps.

import { useEffect, useState } from 'react';
import { useModules } from './modules-store';
import { morningSummaryColumns, morningSummaryPrefs, type MorningSummaryPrefs } from './morning-summary';
import type { UserSettings } from './types';
import { useSaveSettings } from './use-user-setting';

export function useMorningSummary(userSettings: UserSettings | null) {
  const supported = useModules().server('notify.morning-summary');
  const { save, failed } = useSaveSettings();
  const saved = morningSummaryPrefs(userSettings);
  const [prefs, setPrefs] = useState<MorningSummaryPrefs>(saved);
  const savedKey = `${saved.on}|${saved.at}|${saved.quiet}|${saved.ai}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- savedKey stands for `saved`
  useEffect(() => setPrefs(saved), [savedKey, failed]);
  return {
    supported,
    prefs,
    change: (patch: Partial<MorningSummaryPrefs>) => {
      setPrefs((p) => ({ ...p, ...patch }));
      void save(morningSummaryColumns(patch));
    },
    /** The time wheel fires on every step: saves once it settles. */
    changeTime: (at: string) => {
      setPrefs((p) => ({ ...p, at: at.slice(0, 5) }));
      void save(morningSummaryColumns({ at }), 700);
    },
  };
}
