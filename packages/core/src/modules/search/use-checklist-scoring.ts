'use client';

// Scoring one home against the household's checklist, for both apps: the
// answers, the score they add up to, and each category's share of yeses.

import { useCallback, useMemo } from 'react';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { readableRows, useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { apartmentChecklistResponses$ } from '../../data/stores/apartment-checklist-store';
import type { ChecklistItem } from '../../types';
import { calculateScore } from './scoring';

/** Yes, no, or not answered yet. */
export type ChecklistAnswer = boolean | null;

export interface ScoringRow {
  item: ChecklistItem;
  answer: ChecklistAnswer;
  /** A dealbreaker that was answered no. */
  triggered: boolean;
}

export interface ScoringCategory {
  name: string;
  rows: ScoringRow[];
  yes: number;
  /** Yeses among all of its items, 0 to 100. */
  percent: number;
  /** How good the answers so far are. */
  tone: 'success' | 'warning' | 'destructive';
}

/** The checklist's items by category, in the household's order, with the answers in. */
export function scoringCategories(items: readonly ChecklistItem[], answers: Record<string, ChecklistAnswer>, dealbreakers: readonly string[]): ScoringCategory[] {
  const byName = new Map<string, ChecklistItem[]>();
  for (const item of [...items].sort((a, b) => a.order - b.order)) {
    const name = item.category || 'General';
    const list = byName.get(name);
    if (list) list.push(item);
    else byName.set(name, [item]);
  }
  return [...byName].map(([name, list]) => {
    const rows = list.map((item) => ({ item, answer: answers[item.id] ?? null, triggered: dealbreakers.includes(item.id) }));
    const answered = rows.filter((r) => r.answer !== null).length;
    const yes = rows.filter((r) => r.answer === true).length;
    const good = answered > 0 ? Math.round((yes / answered) * 100) : 0;
    return {
      name,
      rows,
      yes,
      percent: (yes / rows.length) * 100,
      tone: good >= 80 ? 'success' : good >= 60 ? 'warning' : 'destructive',
    };
  });
}

export function useChecklistScoring(apartmentId: string, items: ChecklistItem[]) {
  // The items are the household's own checklist, so they all name its group.
  const groupId = items[0]?.group_id;
  const store$ = apartmentChecklistResponses$(groupId);
  useReconnectSync(store$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(store$, null);

  const rows = useRows(store$);
  const answers = useMemo(() => {
    const map: Record<string, ChecklistAnswer> = {};
    for (const r of rows) if (r.apartment_id === apartmentId) map[r.checklist_item_id] = r.value;
    return map;
  }, [rows, apartmentId]);

  /** Null until something is answered. */
  const score = useMemo(() => (Object.keys(answers).length > 0 ? calculateScore(items, answers) : null), [items, answers]);
  const categories = useMemo(() => scoringCategories(items, answers, score?.dealbreakers ?? []), [items, answers, score]);
  const answered = items.filter((i) => (answers[i.id] ?? null) !== null).length;

  const save = useCallback(
    (itemId: string, value: ChecklistAnswer) => {
      if (!groupId) return;
      // Deleted rows too: a cleared answer that is set again has to bring its
      // row back, because the table allows one row per home and item.
      const existing = readableRows(store$.peek(), [], true).find((r) => r.apartment_id === apartmentId && r.checklist_item_id === itemId);
      if (existing) {
        if (value === null) softDeleteRow(existing.id);
        else patchRow(existing.id, { value, deleted: false });
      } else if (value !== null) {
        writeRow({
          id: envRandomUUID(),
          group_id: groupId,
          apartment_id: apartmentId,
          checklist_item_id: itemId,
          value,
          notes: null,
          deleted: false,
          created_at: null as unknown as string,
          updated_at: null as unknown as string,
        });
      }
    },
    [groupId, apartmentId, store$, writeRow, patchRow, softDeleteRow],
  );

  return {
    score,
    /** "Dealbreaker", "2 dealbreakers", or null when none was answered no. */
    dealbreakerLabel: !score?.dealbreakers.length
      ? null
      : score.dealbreakers.length === 1
        ? 'Dealbreaker'
        : `${score.dealbreakers.length} dealbreakers`,
    categories,
    progress: { answered, total: items.length, percent: items.length > 0 ? Math.round((answered / items.length) * 100) : 0 },
    /** A tap: not answered, yes, no, and round again. */
    cycle: (itemId: string) => {
      const now = answers[itemId] ?? null;
      save(itemId, now === null ? true : now ? false : null);
    },
    /** A swipe: this answer, or none when it already was. */
    choose: (itemId: string, value: boolean) => save(itemId, answers[itemId] === value ? null : value),
  };
}
