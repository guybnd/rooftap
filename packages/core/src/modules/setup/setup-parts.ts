// What the web and phone screens of Setup share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { SetupItem } from '../../types';
import { currencySymbol } from '../../currency';

export interface SetupBudgetSummaryProps {
  items: SetupItem[];
}

export const setupMoney = (n: number) => `${currencySymbol()}${n.toLocaleString()}`;

export interface SegmentedBarProps {
  counts: Record<string, number>;
  className?: string;
}

export const SETUP_STATUS_OPTIONS = [
  { value: 'needed' as const, label: 'Needed' },
  { value: 'installed' as const, label: 'Got it' },
];
