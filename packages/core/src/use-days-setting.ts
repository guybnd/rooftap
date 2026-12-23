'use client';

// A setting that is a whole number of days (Settings > Task defaults), typed
// as text on both apps and saved once typing settles.

import { useEffect, useState } from 'react';
import type { HouseholdDaysColumn } from './settings-parts';
import type { UserSettings } from './types';
import { useSaveSettings } from './use-user-setting';

export function useDaysSetting(userSettings: UserSettings | null, column: HouseholdDaysColumn, { fallback, min }: { fallback: number; min: number }) {
  const { save, saving, failed } = useSaveSettings();
  const [days, setDays] = useState('');
  useEffect(() => setDays((userSettings?.[column] ?? fallback).toString()), [userSettings, column, fallback, failed]);
  return {
    days,
    saving,
    changeDays: (text: string) => {
      setDays(text);
      void save({ [column]: text ? Math.max(min, Math.round(Number(text))) : fallback }, 800);
    },
  };
}
