'use client';

// The Costs overview's own state, shared by both apps' CostsOverview: the
// chart's months and the one picked, which category rows are open, and the
// colour picked on the spend bar (the chart then shows only that category).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Observable } from '@legendapp/state';
import type { CostCategory, CostItem } from '../../types';
import { useRows } from '../../data/use-rows';
import type { GroupRecord } from '../../data/create-group-store';
import { monthKeys } from './cost-month';
import { monthLongName } from './cost-month-view';
import { useCostMonths } from './up-overview';
import { parseLocalISODate } from '../../hero';
import { usePickedPeriod, useToday } from '../../hooks/use-today';

/** The chart's months: this one plus the nine before it and the two after. */
export const COST_CHART_BACK = 9;
export const COST_CHART_MONTHS = 12;

/** A $0 grocery "actual" line: left over from a shopping session started then undone. */
const isLiveCostLine = (i: CostItem) => !(i.category === 'grocery_estimate' && !i.is_estimate && (i.amount ?? 0) === 0);

/**
 * The household's cost lines in their order, for both apps' Costs screens.
 * The array stays the same while the lines do, so the twelve months of the
 * chart (useCostMonths) are not worked out again on every render of the screen.
 */
export function useCostItems(items$: Observable<GroupRecord<CostItem>>): CostItem[] {
  const rows = useRows(items$, isLiveCostLine);
  return useMemo(() => [...rows].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)), [rows]);
}

/**
 * `focusItemId`: a link opened Costs at one line (`?focus=<id>`, the
 * Assistant's rows), so its category opens in the month it shows in.
 */
export function useCostsOverview(items: readonly CostItem[], focusItemId: string | null = null) {
  const thisMonth = useToday().slice(0, 7);
  const keys = useMemo(() => monthKeys(parseLocalISODate(`${thisMonth}-01`), -COST_CHART_BACK, COST_CHART_MONTHS), [thisMonth]);
  const months = useCostMonths(items, keys);
  const [picked, setPicked] = usePickedPeriod(thisMonth);
  const month = months.find((m) => m.month === picked) ?? months[COST_CHART_BACK];
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);

  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** An insight's "Show the category": this month, with that category open. Returns the row's id. */
  const openCategory = (category: CostCategory | null): string => {
    const id = category ?? 'none';
    setFocus(null);
    setPicked(keys[COST_CHART_BACK]);
    setOpen((cur) => new Set(cur).add(id));
    return id;
  };

  // Open the linked line's category once, this month first, else the latest month that has it.
  const focusDone = useRef<string | null>(null);
  useEffect(() => {
    if (!focusItemId || focusDone.current === focusItemId) return;
    const order = [months[COST_CHART_BACK], ...months.slice(0, COST_CHART_BACK).reverse(), ...months.slice(COST_CHART_BACK + 1)];
    for (const m of order) {
      if (!m) continue;
      const cats = m.income ? [...m.categories, m.income] : m.categories;
      const hit = cats.find((c) => c.lines.some((l) => l.item?.id === focusItemId));
      if (!hit) continue;
      focusDone.current = focusItemId;
      const id = hit === m.income ? 'income' : hit.category ?? 'none';
      setFocus(null);
      setPicked(m.month);
      setOpen((cur) => new Set(cur).add(id));
      return;
    }
  }, [focusItemId, months, setPicked]);

  return {
    months,
    month,
    /** The picked month's long name ("October"). */
    name: monthLongName(month.month),
    setPicked,
    open,
    toggle,
    focus,
    setFocus,
    /** Pick a colour on the spend bar, or pick it again to clear it. */
    toggleFocus: (key: string) => setFocus((cur) => (cur === key ? null : key)),
    openCategory,
  };
}
