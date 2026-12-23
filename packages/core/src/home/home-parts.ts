// What the web and phone screens of Home share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { UserSettings, Group, CostItem, ApartmentWithScore, Appointment } from '../types';

export type HeroCountdown = UserSettings['home_hero_countdown'];

/** What Home hands every Space. */
export interface HomeSpaceProps {
  group: Group;
  currentUserId: string | null;
  /** Filtered to its shortcut, it shows everything. */
  expanded: boolean;
  costItems: CostItem[];
  budgetCents: number | null;
  apartments: ApartmentWithScore[];
  appointments: Appointment[];
  now: Date;
}

export const MONEY_SPACE_FILL_CLASS = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive', neutral: 'bg-foreground/45' } as const;
