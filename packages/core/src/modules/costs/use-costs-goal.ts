'use client';

// Settings > Costs > Monthly goal on both apps: typed in dollars, kept in
// cents in user_settings.costs_budget_monthly.

import { useEffect, useState } from 'react';
import { parsePriceInput } from '../../money-format';
import type { UserSettings } from '../../types';
import { useSaveSettings } from '../../use-user-setting';

export function useCostsGoal(userSettings: UserSettings | null) {
  const goal = userSettings?.costs_budget_monthly;
  const { save, saving, failed } = useSaveSettings();
  const [draft, setDraft] = useState('');
  useEffect(() => setDraft(goal != null ? (goal / 100).toString() : ''), [goal, failed]);
  return {
    draft,
    saving,
    change: (text: string) => {
      setDraft(text);
      void save({ costs_budget_monthly: parsePriceInput(text) }, 700);
    },
  };
}
