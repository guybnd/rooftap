'use client';

// Settings > Assistant, the money side, on both apps. "Spending" is the
// household's own controls; "Usage" is what was spent in a month, by person
// (with each person's allowance and a lookups-only switch), by feature and by
// model. Owners change things; everyone sees.

import { useState } from 'react';
import { useServerSetting } from '../../data/use-server-setting';
import { checkBudget, microsToCents, usageMonth, type AssistantSettings, type AtLimit } from './assistant';
import type { AssistantApi, AssistantUsage } from './assistant-api';
import { budgetPercent, shiftUsageMonth, usageMonthLabel } from './assistant-usage';
import { useAssistantSettings } from './use-assistant-settings';

/** What happens at the limit, said in a line under the choice. */
export const AT_LIMIT_HELP: Record<AtLimit, string> = {
  warn: "Keeps going and tells you it's over.",
  cheap: 'Switches to the quick-ask model for the rest of the month.',
  stop: 'Stops until next month or until an owner raises the budget.',
};

/** The household's number settings, in the panel's order. */
export const ASSISTANT_NUMBER_SETTINGS: readonly {
  field: 'warnAtPercent' | 'contextMessages' | 'quickAskIdleMinutes';
  title: string;
  caption: string;
  min: number;
  max: number;
}[] = [
  { field: 'warnAtPercent', title: 'Warn at', caption: 'Percent of a budget or allowance.', min: 1, max: 100 },
  { field: 'contextMessages', title: 'Messages remembered', caption: 'Recent messages sent with each reply. Fewer costs less.', min: 2, max: 100 },
  { field: 'quickAskIdleMinutes', title: 'Quick asks stay open', caption: 'Minutes a quick ask takes follow-ups after the last message.', min: 1, max: 1440 },
];

/** A meter for spend against one budget, or null when there is no budget. */
export function budgetMeter(spentMicros: number, budgetCents: number | null, warnAtPercent: number) {
  if (budgetCents === null) return null;
  return {
    percent: budgetPercent(spentMicros, budgetCents) ?? 0,
    tone: checkBudget(microsToCents(spentMicros), budgetCents, 'warn', warnAtPercent).status,
  };
}

export interface MemberLimitPatch {
  monthlyBudgetCents?: number | null;
  readOnly?: boolean;
}

/** The usage with one person's limits changed. */
export function withMemberLimit(usage: AssistantUsage, userId: string, patch: MemberLimitPatch): AssistantUsage {
  return {
    ...usage,
    members: usage.members.map((m) =>
      m.userId === userId
        ? {
            ...m,
            ...(patch.monthlyBudgetCents !== undefined ? { budgetCents: patch.monthlyBudgetCents } : {}),
            ...(patch.readOnly !== undefined ? { readOnly: patch.readOnly } : {}),
          }
        : m,
    ),
  };
}

export function useAssistantSpending(api: AssistantApi) {
  const [month, setMonth] = useState(usageMonth());
  const { value: usage, reload, change } = useServerSetting<AssistantUsage>(() => api.usage(month), { key: month, onLoadError: 'clear' });
  const { settings, isOwner, save } = useAssistantSettings(api, {
    // The usage answer carries the budget and the warning line, so it follows them.
    saved: (patch) => ('monthlyBudgetCents' in patch || 'warnAtPercent' in patch) && void reload(),
  });
  return {
    settings,
    isOwner,
    save: (patch: Partial<AssistantSettings>) => void save(patch),
    usage,
    saveLimit: (userId: string, patch: MemberLimitPatch) =>
      void change((u) => withMemberLimit(u, userId, patch), async () => void (await api.saveMemberLimit(userId, patch))),
    monthLabel: usageMonthLabel(month),
    isThisMonth: month === usageMonth(),
    earlier: () => setMonth((m) => shiftUsageMonth(m, -1)),
    later: () => setMonth((m) => shiftUsageMonth(m, 1)),
  };
}
