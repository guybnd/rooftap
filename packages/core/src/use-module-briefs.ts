'use client';

// The device side of the helpers whose briefs only show facts and rows that
// act on their own (Money, Week, Dinners, Gifts): each opens its stores only
// while its helper's chat is open (a null group opens nothing), and builds
// the same brief the server puts in the prompt. Their rows have no brief
// action of their own: a cost or to-do row is the module's real row, and a
// night or an occasion opens its screen.

import { useMemo } from 'react';
import { useReconnectSync } from './data/create-group-store';
import { useRows } from './data/use-rows';
import { costItems$ } from './data/stores/cost-items-store';
import { householdTasks$ } from './data/stores/household-tasks-store';
import { mealPlanEntries$ } from './data/stores/meal-plan-store';
import { recipes$ } from './data/stores/recipes-store';
import { giftIdeas$, occasions$ } from './data/stores/occasions-stores';
import type { HelperBrief, HelperBriefState } from './module-helpers';
import { moneyBrief } from './modules/costs/helper-brief';
import { weekBrief } from './modules/household/helper-brief';
import { dinnersBrief } from './modules/meals/helper-brief';
import { giftsBrief } from './modules/occasions/helper-brief';
import { visibleTo } from './privacy';

interface BriefInput {
  /** Set only while this helper's chat is open. */
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  /** YYYY-MM-DD. */
  today: string;
}

const none = () => 0;
const noop = () => {};

/** A brief whose rows act through their own module rows: nothing for the brief itself to do. */
function factsOnly(brief: HelperBrief | null): HelperBriefState {
  return { brief, add: noop, act: noop, all: none, dismiss: noop };
}

// Each helper reads through useRows, so its rows keep their identity until one changes and the brief
// builds once per change, not on every render.
function useFactsOnly(brief: HelperBrief | null): HelperBriefState {
  return useMemo(() => factsOnly(brief), [brief]);
}

export function useMoneyHelper({ groupId, today }: BriefInput): HelperBriefState {
  const items$ = costItems$(groupId ?? undefined);
  useReconnectSync(items$);
  const items = useRows(items$);
  const brief = useMemo(() => (groupId ? moneyBrief({ items, today }) : null), [groupId, items, today]);
  return useFactsOnly(brief);
}

export function useWeekHelper({ groupId, currentUserId, today }: BriefInput): HelperBriefState {
  const tasks$ = householdTasks$(groupId ?? undefined);
  useReconnectSync(tasks$);
  const tasks = useRows(tasks$, visibleTo('household_tasks', currentUserId));
  const brief = useMemo(() => (groupId ? weekBrief({ tasks, today, me: currentUserId }) : null), [groupId, tasks, today, currentUserId]);
  return useFactsOnly(brief);
}

export function useDinnersHelper({ groupId, today }: BriefInput): HelperBriefState {
  const entries$ = mealPlanEntries$(groupId ?? undefined);
  const recs$ = recipes$(groupId ?? undefined);
  useReconnectSync(entries$);
  const entries = useRows(entries$);
  const recipes = useRows(recs$);
  const brief = useMemo(() => (groupId ? dinnersBrief({ entries, recipes, today }) : null), [groupId, entries, recipes, today]);
  return useFactsOnly(brief);
}

export function useGiftsHelper({ groupId, currentUserId, today }: BriefInput): HelperBriefState {
  const occ$ = occasions$(groupId ?? undefined);
  const ideas$ = giftIdeas$(groupId ?? undefined);
  useReconnectSync(occ$);
  useReconnectSync(ideas$);
  const occasions = useRows(occ$, visibleTo('occasions', currentUserId));
  const ideas = useRows(ideas$, visibleTo('gift_ideas', currentUserId));
  const brief = useMemo(() => (groupId ? giftsBrief({ occasions, ideas, today, me: currentUserId }) : null), [groupId, occasions, ideas, today, currentUserId]);
  return useFactsOnly(brief);
}
