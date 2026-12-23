'use client';

// Settings > Rent budget on both apps: the weekly rent range that tints listings.

import { useEffect, useState } from 'react';
import { parseWholeDollarsInput } from './money-format';
import type { UserSettings } from './types';
import { useSaveSettings } from './use-user-setting';

export function useRentBudget(userSettings: UserSettings | null) {
  const { save: saveSettings, saving, failed } = useSaveSettings();
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  useEffect(() => {
    setMin(userSettings?.rent_min?.toString() ?? '');
    setMax(userSettings?.rent_max?.toString() ?? '');
  }, [userSettings, failed]);
  const save = (rentMin: string, rentMax: string) => void saveSettings({ rent_min: parseWholeDollarsInput(rentMin), rent_max: parseWholeDollarsInput(rentMax) }, 800);
  return {
    min,
    max,
    saving,
    changeMin: (text: string) => {
      setMin(text);
      save(text, max);
    },
    changeMax: (text: string) => {
      setMax(text);
      save(min, text);
    },
  };
}
